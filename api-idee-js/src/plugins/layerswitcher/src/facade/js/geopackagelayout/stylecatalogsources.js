/**
 * Fuentes del catálogo de estilos de un GeoPackage de visor. Todas tienen la misma
 * interfaz, load(): Promise<{entries: Array<Object>, origin: String}>, y sus
 * dependencias (descarga y filas) se inyectan, así que el módulo no depende de la API.
 */

/**
 * Origen de un catálogo.
 * @const
 * @type {Object<String, String>}
 */
export const ORIGINS = Object.freeze({
  REMOTE: 'remote',
  PACKAGE: 'package',
});

/**
 * Catálogo publicado en la URL de visor_Metadata.styleURL: un array JSON de entradas.
 */
export class RemoteStyleCatalogSource {
  /**
   * @param {String} url URL del catálogo.
   * @param {function(String): Promise<*>} getJSON Descarga y lectura del JSON.
   */
  constructor(url, getJSON) {
    this.url_ = url;
    this.getJSON_ = getJSON;
  }

  /**
   * Descarga el catálogo.
   * @returns {Promise<{entries: Array<Object>, origin: String}>} Entradas; rechaza si la
   * descarga falla o si la respuesta no es un array.
   */
  load() {
    return Promise.resolve().then(() => this.getJSON_(this.url_)).then((json) => {
      if (!Array.isArray(json)) {
        throw new Error(`invalid style catalogue: ${this.url_}`);
      }
      return { entries: json, origin: ORIGINS.REMOTE };
    });
  }
}

/**
 * Estilos incluidos en la tabla rangetypes del paquete. Cada objeto de estilo lleva su
 * propio nombre con el sufijo de su geometría, como las entradas del catálogo remoto.
 */
export class PackageStyleCatalogSource {
  /**
   * @param {Array<{points: Object|null, lines: Object|null, polygons: Object|null}>} rows
   * Filas normalizadas de rangetypes.
   */
  constructor(rows) {
    this.rows_ = rows;
  }

  /**
   * Reúne las entradas con nombre del paquete.
   * @returns {Promise<{entries: Array<Object>, origin: String}>} Entradas; rechaza si el
   * paquete no incluye ninguna.
   */
  load() {
    return Promise.resolve().then(() => {
      const entries = this.rows_
        .flatMap(({ points, lines, polygons }) => [polygons, lines, points])
        .filter((entry) => entry !== null && typeof entry.name === 'string');
      if (entries.length === 0) {
        throw new Error('the package does not include styles');
      }
      return { entries, origin: ORIGINS.PACKAGE };
    });
  }
}

/**
 * Usa la primera fuente que responda, en orden.
 */
export class FallbackStyleCatalogSource {
  /**
   * @param {Array<{load: function(): Promise<Object>}>} sources Fuentes por prioridad.
   */
  constructor(sources) {
    this.sources_ = sources;
  }

  /**
   * Carga la primera fuente disponible.
   * @returns {Promise<{entries: Array<Object>, origin: String, failures: Array<*>}>}
   * Catálogo y errores de las fuentes anteriores que fallaron; si fallan todas, rechaza
   * con un Error cuya propiedad failures tiene los errores de cada fuente.
   */
  load() {
    const failures = [];
    const attempt = (index) => {
      let result;
      if (index >= this.sources_.length) {
        const error = new Error('no style catalogue available');
        error.failures = [...failures];
        result = Promise.reject(error);
      } else {
        result = Promise.resolve()
          .then(() => this.sources_[index].load())
          .then((catalog) => ({ ...catalog, failures: [...failures] }), (error) => {
            failures.push(error);
            return attempt(index + 1);
          });
      }
      return result;
    };
    return attempt(0);
  }
}
