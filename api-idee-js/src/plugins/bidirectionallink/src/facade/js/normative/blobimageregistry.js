/**
 * URLs blob: de las imágenes del paquete, creadas bajo demanda y liberadas al terminar
 * la sesión.
 */

/**
 * Registro de las imágenes de la tabla images.
 */
export default class BlobImageRegistry {
  /**
   * @param {Map<String, {bytes: Uint8Array, mimeType: String}>} images Imágenes válidas por
   * nombre.
   * @param {Object} [urlApi] API de URL (window.URL); sustituible en pruebas.
   */
  constructor(images, urlApi = window.URL) {
    this.images_ = images || new Map();
    this.urlApi_ = urlApi;

    /**
     * URLs creadas, por nombre.
     * @private
     * @type {Map<String, String>}
     */
    this.urls_ = new Map();
  }

  /**
   * Busca una imagen por su nombre exacto y, si no existe, sin distinguir mayúsculas.
   * @private
   * @param {String} name Nombre.
   * @returns {String|undefined} Nombre registrado.
   */
  findName_(name) {
    let found;
    if (this.images_.has(name)) {
      found = name;
    } else {
      const lower = name.toLowerCase();
      found = [...this.images_.keys()].find((key) => key.toLowerCase() === lower);
    }
    return found;
  }

  /**
   * URL de una imagen.
   * @param {String} name Nombre de la imagen en el HTML.
   * @returns {String|null} URL blob: o null si no existe.
   */
  resolve(name) {
    const key = this.findName_(name);
    let url = null;
    if (key !== undefined) {
      if (!this.urls_.has(key)) {
        const { bytes, mimeType } = this.images_.get(key);
        this.urls_.set(key, this.urlApi_.createObjectURL(new Blob([bytes], { type: mimeType })));
      }
      url = this.urls_.get(key);
    }
    return url;
  }

  /**
   * Libera todas las URLs creadas.
   */
  dispose() {
    this.urls_.forEach((url) => this.urlApi_.revokeObjectURL(url));
    this.urls_.clear();
  }
}
