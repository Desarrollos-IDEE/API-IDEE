/**
 * @module IDEE/impl/control/SelectionZoomControl
 */

/**
 * @classdesc
 * Implementación para Cesium del control SelectionZoom.
 *
 * Las coordenadas se transforman a la proyección del mapa (getProjection().code), que en
 * Cesium es EPSG:4979: longitud y latitud en grados.
 *
 * @api
 */
export default class SelectionZoomControl extends IDEE.impl.Control {
  constructor() {
    super();

    /**
     * Identificador del último movimiento de cámara. La altura del terreno se consulta de
     * forma asíncrona: si entretanto se elige otra opción o se restaura la vista, el
     * centrado pendiente se descarta. Si el control se destruye, también (la base pone
     * facadeMap_ a null).
     * @private
     * @type {Number}
     */
    this.moveId_ = 0;
  }

  /**
   * Este método transforma un punto a la proyección del mapa (EPSG:4979): longitud y
   * latitud.
   *
   * @private
   * @function
   * @param {Array<Number>} point [x, y].
   * @param {String} srs Sistema de referencia del punto.
   * @returns {Array<Number>} [longitud, latitud].
   */
  toLonLat_(point, srs) {
    return proj4(srs, this.facadeMap_.getProjection().code, [point[0], point[1]]);
  }

  /**
   * Este método encuadra una extensión: transforma sus cuatro esquinas a longitud y
   * latitud, toma sus límites y la aplica con setBbox del mapa.
   *
   * @public
   * @function
   * @param {Array<Number>} bbox [minX, minY, maxX, maxY].
   * @param {String} srs Sistema de referencia de la extensión.
   * @api
   */
  fitExtent(bbox, srs) {
    this.moveId_ += 1;
    const corners = [
      [bbox[0], bbox[1]],
      [bbox[0], bbox[3]],
      [bbox[2], bbox[1]],
      [bbox[2], bbox[3]],
    ].map((corner) => this.toLonLat_(corner, srs));
    const lons = corners.map((corner) => corner[0]);
    const lats = corners.map((corner) => corner[1]);
    this.facadeMap_.setBbox([
      Math.min(...lons),
      Math.min(...lats),
      Math.max(...lons),
      Math.max(...lats),
    ]);
  }

  /**
   * Este método devuelve la distancia de la cámara correspondiente a un nivel de zoom,
   * con el mismo redondeo y tope que setZoom del mapa en Cesium.
   *
   * @private
   * @function
   * @param {Number} zoom Nivel de zoom.
   * @returns {Number} Distancia en metros.
   */
  getRange_(zoom) {
    const table = this.facadeMap_.zoom_meters;
    const level = Math.round(zoom);
    const values = Object.values(table);
    return table[level] === undefined ? Number(values[values.length - 1]) : table[level];
  }

  /**
   * Este método obtiene la altura del terreno en un punto: la del modelo de terreno a su
   * máxima resolución o 0 si el mapa no tiene terreno o no hay datos.
   *
   * @private
   * @function
   * @param {Array<Number>} lonLat [longitud, latitud].
   * @returns {Promise<Number>} Altura en metros.
   */
  getTerrainHeight_(lonLat) {
    const { terrainProvider } = this.facadeMap_.getMapImpl();
    let height = Promise.resolve(0);
    if (Cesium.defined(terrainProvider) && Cesium.defined(terrainProvider.availability)) {
      const position = Cesium.Cartographic.fromDegrees(lonLat[0], lonLat[1]);
      height = Cesium.sampleTerrainMostDetailed(terrainProvider, [position])
        .then((samples) => (Number.isFinite(samples[0].height) ? samples[0].height : 0))
        .catch(() => 0);
    }
    return height;
  }

  /**
   * Este método coloca la cámara en vertical sobre el punto de destino, a la distancia
   * del zoom y orientada al norte. Z es la altura del destino; sin Z se usa la del terreno.
   *
   * @public
   * @function
   * @param {Array<Number>} center [x, y] o [x, y, z].
   * @param {Number} zoom Nivel de zoom.
   * @param {String} srs Sistema de referencia de x e y.
   * @api
   */
  centerOn(center, zoom, srs) {
    this.moveId_ += 1;
    const moveId = this.moveId_;
    const lonLat = this.toLonLat_(center, srs);
    const range = this.getRange_(zoom);
    const height = center.length > 2 ? Promise.resolve(center[2]) : this.getTerrainHeight_(lonLat);
    height.then((targetHeight) => {
      if (moveId === this.moveId_ && this.facadeMap_) {
        this.facadeMap_.getMapImpl().camera.setView({
          destination: Cesium.Cartesian3.fromDegrees(lonLat[0], lonLat[1], targetHeight + range),
          orientation: {
            heading: 0,
            pitch: -Cesium.Math.PI_OVER_TWO,
            roll: 0,
          },
        });
      }
    });
  }

  /**
   * Este método devuelve la vista actual: posición y orientación de la cámara.
   *
   * @public
   * @function
   * @returns {Object} Vista.
   * @api
   */
  captureView() {
    const { camera } = this.facadeMap_.getMapImpl();
    return {
      position: Cesium.Cartesian3.clone(camera.position),
      heading: camera.heading,
      pitch: camera.pitch,
      roll: camera.roll,
    };
  }

  /**
   * Este método restaura una vista devuelta por captureView.
   *
   * @public
   * @function
   * @param {Object} view Vista.
   * @api
   */
  restoreView(view) {
    this.moveId_ += 1;
    this.facadeMap_.getMapImpl().camera.setView({
      destination: view.position,
      orientation: {
        heading: view.heading,
        pitch: view.pitch,
        roll: view.roll,
      },
    });
  }
}
