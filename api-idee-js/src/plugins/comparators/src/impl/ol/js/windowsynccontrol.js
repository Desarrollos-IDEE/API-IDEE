/**
 * @module IDEE/impl/control/WindowSyncControl
 */

/**
 * Ejecuta una acción sobre el mapa de una ventana si sigue abierta.
 *
 * @param {Object} entry Entrada de la lista de mapas ({ map, window }).
 * @param {Function} action Acción que recibe el mapa de OpenLayers.
 * @returns {Boolean} Verdadero si la acción se ha ejecutado.
 */
const runOnOpenMap = (entry, action) => {
  let done = false;
  if (!entry.window || !entry.window.closed) {
    try {
      action(entry.map.getMapImpl());
      done = true;
    } catch (error) {
      done = false;
    }
  }
  return done;
};

export default class WindowSyncControl extends IDEE.impl.Control {
  /**
     * This function adds the control to the specified map
     *
     * @public
     * @function
     * @param {IDEE.Map} map to add the plugin
     * @param {HTMLElement} html of the plugin
     * @api stable
     */
  addTo(map) {}

  /**
   * Sincroniza la vista de todos los mapas cuando cualquiera de ellos termina de moverse.
   *
   * @public
   * @function
   * @param {Array<Object>} maps Mapas de las ventanas ({ id, map, window }).
   * @api stable
   */
  handleMoveMap(maps) {
    this.maps = maps;
    this.fnEventMaps = this.addEventListeners.bind(this);

    maps.forEach((entry) => {
      runOnOpenMap(entry, (olMap) => olMap.on(['moveend', 'rotateend'], this.fnEventMaps));
    });
  }

  /**
   * Retira la sincronización de los mapas.
   *
   * @public
   * @function
   * @param {Array<Object>} maps Mapas de las ventanas ({ id, map, window }).
   * @api stable
   */
  removeEventListeners(maps) {
    if (this.fnEventMaps) {
      maps.forEach((entry) => {
        runOnOpenMap(entry, (olMap) => olMap.un(['moveend', 'rotateend'], this.fnEventMaps));
      });
      this.fnEventMaps = null;
    }
  }

  /**
   * Copia la vista del mapa de origen en el de destino.
   *
   * @public
   * @function
   * @param {IDEE.Map} sourceMap Mapa de origen.
   * @param {IDEE.Map} targetMap Mapa de destino.
   * @api stable
   */
  syncView(sourceMap, targetMap) {
    runOnOpenMap({ map: sourceMap }, (olMap) => this.evtChangeMaps(olMap, targetMap));
  }

  evtChangeMaps(map1Ol, map2) {
    const map2Ol = map2.getMapImpl();
    const view = map1Ol.getView();
    const center = view.getCenter();
    const zoom = view.getZoom();
    const rotation = view.getRotation();

    map2Ol.getView().animate({
      center,
      zoom,
      rotation,
      duration: 100,
    });
  }

  addEventListeners(evt) {
    this.maps.forEach((entry) => {
      runOnOpenMap(entry, () => this.evtChangeMaps(evt.map, entry.map));
    });
  }
}
