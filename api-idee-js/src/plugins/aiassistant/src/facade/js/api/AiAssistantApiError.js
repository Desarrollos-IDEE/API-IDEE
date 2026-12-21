/**
 * Error normalizado para las llamadas al servicio del asistente de IA.
 *
 * No depende de IDEE ni de ningún framework: es una simple subclase de
 * Error, pensada para poder copiarse tal cual a otro proyecto (p.ej.
 * Angular) sin adaptaciones.
 */
export default class AiAssistantApiError extends Error {
  /**
   * @param {Object} params
   * @param {number} params.status Código HTTP (0 si ha sido un fallo de red).
   * @param {string} params.code Código corto identificando el tipo de error
   *   ('network_error', 'bad_request', 'unauthorized', 'not_found',
   *   'validation_error', 'server_error', 'unknown_error').
   * @param {string} [params.detail] Mensaje de detalle, cuando el servicio lo da.
   * @param {Array<Object>} [params.errors] Lista de errores de validación (HTTP 422).
   * @param {Error} [params.cause] Error original (p.ej. el de fetch), si lo hay.
   */
  constructor({
    status, code, detail, errors, cause,
  }) {
    super(detail || code);
    this.name = 'AiAssistantApiError';
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.errors = errors || null;
    this.cause = cause || null;
  }

  /**
   * Construye el error a partir de una respuesta HTTP no satisfactoria.
   *
   * @param {number} status Código HTTP de la respuesta.
   * @param {*} data Cuerpo de la respuesta ya parseado (o null si no era JSON).
   * @returns {AiAssistantApiError}
   */
  static fromResponse(status, data) {
    const codeByStatus = {
      400: 'bad_request',
      401: 'unauthorized',
      404: 'not_found',
      422: 'validation_error',
    };
    const code = codeByStatus[status] || (status >= 500 ? 'server_error' : 'unknown_error');

    let detail;
    let errors;
    if (Array.isArray(data && data.detail)) {
      // Forma de FastAPI para 422: detail es un array de errores de validación.
      errors = data.detail;
      detail = errors.map((e) => e.msg).filter(Boolean).join(' / ') || undefined;
    } else if (typeof (data && data.detail) === 'string') {
      // Forma habitual de FastAPI para 400/401/404: detail es un string.
      detail = data.detail;
    }

    return new AiAssistantApiError({
      status, code, detail, errors,
    });
  }

  /**
   * Error de red (no ha habido respuesta del servidor: timeout, CORS, sin
   * conexión, etc.).
   *
   * @param {Error} cause
   * @returns {AiAssistantApiError}
   */
  static networkError(cause) {
    return new AiAssistantApiError({ status: 0, code: 'network_error', cause });
  }
}
