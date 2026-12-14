/**
 * Paquetes con tablas de visor que hay en el mapa, en orden de llegada, entre los que el
 * usuario puede elegir la normativa del panel. Sin dependencias de la API.
 */

/**
 * Registro de paquetes de visor.
 */
export default class VisorPackageRegistry {
  constructor() {
    /**
     * Paquetes registrados, ordenados por llegada.
     * @private
     * @type {Array<{geopackage: Object, schema: Object, arrival: Number}>}
     */
    this.entries_ = [];
  }

  /**
   * Número de paquetes registrados.
   * @returns {Number} Paquetes.
   */
  get size() {
    return this.entries_.length;
  }

  /**
   * Entradas registradas.
   * @returns {Array<{geopackage: Object, schema: Object, arrival: Number}>} Entradas en
   * orden de llegada.
   */
  list() {
    return [...this.entries_];
  }

  /**
   * Registra un paquete. Si ya estaba registrado se conserva su entrada.
   * @param {{geopackage: Object, schema: Object, arrival: Number}} entry Paquete, esquema
   * detectado y orden de llegada.
   * @returns {{geopackage: Object, schema: Object, arrival: Number}} Entrada registrada.
   */
  add(entry) {
    let registered = this.get(entry.geopackage);
    if (registered === null) {
      registered = { ...entry };
      this.entries_ = [...this.entries_, registered].sort((a, b) => a.arrival - b.arrival);
    }
    return registered;
  }

  /**
   * Entrada de un paquete.
   * @param {Object} geopackage Paquete.
   * @returns {Object|null} Entrada o null si no está registrado.
   */
  get(geopackage) {
    return this.entries_.find((entry) => entry.geopackage === geopackage) || null;
  }

  /**
   * Entrada por orden de llegada.
   * @param {Number} arrival Orden de llegada.
   * @returns {Object|null} Entrada o null si no existe.
   */
  getByArrival(arrival) {
    return this.entries_.find((entry) => entry.arrival === arrival) || null;
  }

  /**
   * Quita los paquetes que ya no cumplen una condición.
   * @param {function(Object): Boolean} isAvailable Indica si un paquete sigue disponible
   * (por ejemplo, si alguna de sus capas está en el mapa).
   * @returns {Array<Object>} Entradas quitadas.
   */
  prune(isAvailable) {
    const removed = this.entries_.filter((entry) => !isAvailable(entry.geopackage));
    this.entries_ = this.entries_.filter((entry) => !removed.includes(entry));
    return removed;
  }

  /**
   * Opciones del selector, en orden de llegada. Las etiquetas repetidas se numeran para
   * distinguir paquetes con el mismo nombre.
   * @param {function(Object): String} labelOf Etiqueta de un paquete.
   * @returns {Array<{value: Number, label: String}>} Opciones.
   */
  options(labelOf) {
    const totals = new Map();
    const labels = this.entries_.map((entry) => String(labelOf(entry.geopackage) || ''));
    labels.forEach((label) => totals.set(label, (totals.get(label) || 0) + 1));
    const seen = new Map();
    return this.entries_.map((entry, index) => {
      const label = labels[index];
      const count = (seen.get(label) || 0) + 1;
      seen.set(label, count);
      return { value: entry.arrival, label: totals.get(label) > 1 ? `${label} (${count})` : label };
    });
  }
}
