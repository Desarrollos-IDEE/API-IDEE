/**
 * Traspaso de la conversación entre instancias del plugin.
 *
 * Al cambiar de implementación (2D ⇄ 3D) el ImplementationSwitcher destruye el
 * plugin y, en el mismo ciclo síncrono, crea otro con el núcleo de destino (que es
 * otro bundle, con sus propias clases). Para no perder el chat, el plugin destruido
 * deja su estado en `window` y el nuevo lo recoge al añadirse al mapa.
 *
 * Si nadie lo recoge en ese ciclo (se ha eliminado el plugin de verdad), se ejecuta
 * `onUnclaimed`, que cierra la sesión en el servicio como hasta ahora.
 */

// Symbol.for: la misma clave para los bundles de OpenLayers y Cesium
const TRANSFER_KEY = Symbol.for('idee.plugin.aiassistant.conversation');

/**
 * Deja el estado de la conversación disponible para la siguiente instancia.
 *
 * @param {Object} state Estado del plugin (conversación, panel abierto...).
 * @param {string} [serviceUrl] Servicio al que pertenece la sesión.
 * @param {Function} onUnclaimed Se ejecuta si ninguna instancia lo recoge.
 */
export const stashConversation = (state, serviceUrl, onUnclaimed) => {
  const slot = { state, serviceUrl, claimed: false };
  window[TRANSFER_KEY] = slot;
  setTimeout(() => {
    if (window[TRANSFER_KEY] === slot) {
      delete window[TRANSFER_KEY];
    }
    if (!slot.claimed) {
      onUnclaimed();
    }
  }, 0);
};

/**
 * Recoge el estado dejado por la instancia anterior, si es del mismo servicio.
 *
 * @param {string} [serviceUrl] Servicio de la nueva instancia.
 * @returns {Object|null} Estado, o null si no hay nada que recoger.
 */
export const claimConversation = (serviceUrl) => {
  const slot = window[TRANSFER_KEY];
  if (!slot || slot.claimed || slot.serviceUrl !== serviceUrl) {
    return null;
  }
  slot.claimed = true;
  delete window[TRANSFER_KEY];
  return slot.state;
};
