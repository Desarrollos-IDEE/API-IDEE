import AiAssistantApiError from './AiAssistantApiError';

/**
 * @typedef {Object} AskResponse
 * @property {string} answer Respuesta en lenguaje natural.
 * @property {string[]} artifact_ids Identificadores de resultados geográficos
 *   generados por la pregunta (para pedir con getArtifactGeometry/getArtifactMeta).
 * @property {string[]} [phases] Fases del razonamiento del agente.
 * @property {{messages: number}} [session] Metadatos de la sesión.
 * @property {string} session_id Identificador de la conversación; hay que
 *   reenviarlo en la siguiente pregunta para mantener el contexto.
 * @property {{steps: number, total_s: number}} [timing]
 * @property {{completion: number, prompt: number, total: number}} [tokens]
 * @property {Array<Object>} [trace] Traza de herramientas usadas por el agente.
 */

/**
 * @typedef {Object} ArtifactMeta
 * @property {string} artifact_id
 * @property {number} feature_count
 * @property {string} created_at Fecha ISO 8601.
 * @property {string} dataset
 * @property {string} feature_type
 * @property {string} access
 * @property {Object} filter
 */

/**
 * URL base del servicio por defecto, usada cuando no se indica `serviceUrl`.
 * Vacía = rutas relativas al origen de la página.
 * TODO: adaptar al valor del entorno al desplegar.
 */
const DEFAULT_BASE_URL = '';

/**
 * Normaliza la respuesta (ambigua) de GET /artifacts/{id}: el contrato del
 * servicio solo garantiza que es un "string", así que puede llegar tal cual
 * (un GeoJSON ya serializado que hay que parsear) o, si en el futuro cambia,
 * como un objeto ya parseado. Función portable, sin dependencias.
 *
 * @param {*} raw Lo que devuelva AiAssistantApiClient#getArtifactGeometry.
 * @returns {Object|null} GeoJSON, o null si no se ha podido interpretar.
 * @api
 */
export function parseArtifactGeometry(raw) {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw === 'object') {
    return raw;
  }
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch (parseError) {
      return null;
    }
  }
  return null;
}

/**
 * Cliente del servicio REST del asistente de IA.
 *
 * Solo usa `fetch` y JS estándar (sin IDEE, sin OpenLayers, sin nada
 * específico de este proyecto), para poder llevarse tal cual a otro sitio
 * (p.ej. como servicio de Angular, envolviendo cada método en un
 * Observable con `from(...)` si se prefiere ese estilo).
 *
 * @api
 */
export default class AiAssistantApiClient {
  /**
   * @param {Object} [options]
   * @param {string} [options.baseUrl] URL base del servicio (sin barra final).
   *   Si se omite, se usan rutas relativas al origen de la página.
   */
  constructor(options = {}) {
    this.baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  }

  /**
   * Envía una pregunta al agente.
   *
   * @param {string} question Texto escrito por el usuario.
   * @param {string} [sessionId] Identificador de conversación devuelto por una
   *   llamada anterior a ask(); si se omite, el servicio abre una nueva.
   * @returns {Promise<AskResponse>}
   * @api
   */
  ask(question, sessionId) {
    const body = { question };
    if (sessionId) {
      body.session_id = sessionId;
    }
    return this.request_('POST', '/ask', body);
  }

  /**
   * Envía una pregunta al agente en modo streaming (`text/event-stream`):
   * los eventos `phase`, `tool` y `delta` se van entregando a medida que
   * ocurren, y el evento final `done` trae el mismo cuerpo que devolvería
   * ask() sin streaming.
   *
   * @param {string} question Texto escrito por el usuario.
   * @param {string} [sessionId] Identificador de conversación de una
   *   llamada anterior; si se omite, el servicio abre una nueva.
   * @param {Object} [handlers]
   * @param {function(string)} [handlers.onPhase] Se llama con el texto de la fase.
   * @param {function(string, number)} [handlers.onTool] Se llama con el
   *   nombre de la herramienta y el número de vuelta.
   * @param {function(string, number)} [handlers.onDelta] Se llama con cada
   *   fragmento de texto de la respuesta y el número de vuelta.
   * @returns {Promise<AskResponse>} Resuelve con el mismo cuerpo que trae el evento `done`.
   * @api
   */
  async askStream(question, sessionId, handlers = {}) {
    const body = { question, stream: true };
    if (sessionId) {
      body.session_id = sessionId;
    }

    let response;
    try {
      response = await fetch(`${this.baseUrl}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (networkError) {
      throw AiAssistantApiError.networkError(networkError);
    }

    if (!response.ok) {
      const data = await this.parseJsonBody_(response);
      throw AiAssistantApiError.fromResponse(response.status, data);
    }

    return this.consumeEventStream_(response, handlers);
  }

  /**
   * Lee un cuerpo `text/event-stream` fragmento a fragmento, despachando
   * cada evento SSE a su manejador correspondiente, hasta que llega `done`
   * o `error`.
   *
   * @private
   * @param {Response} response
   * @param {Object} handlers Ver askStream().
   * @returns {Promise<AskResponse>}
   */
  async consumeEventStream_(response, handlers) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const { done: streamDone, value } = await reader.read();
      if (streamDone) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split('\n\n');
      buffer = events.pop();

      for (let i = 0; i < events.length; i += 1) {
        const result = this.dispatchEvent_(events[i], handlers);
        if (result) {
          return result;
        }
      }
    }

    throw new AiAssistantApiError({ status: 0, code: 'network_error' });
  }

  /**
   * Interpreta un bloque de evento SSE ("event: ...\ndata: ...") y llama al
   * manejador correspondiente.
   *
   * @private
   * @param {string} rawEvent
   * @param {Object} handlers Ver askStream().
   * @returns {AskResponse|undefined} El cuerpo final, si el evento era `done`.
   */
  dispatchEvent_(rawEvent, handlers) {
    let eventName = 'message';
    const dataLines = [];

    rawEvent.split('\n').forEach((line) => {
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trim());
      }
    });

    if (dataLines.length === 0) {
      return undefined;
    }

    let data;
    try {
      data = JSON.parse(dataLines.join('\n'));
    } catch (parseError) {
      return undefined;
    }

    switch (eventName) {
      case 'phase':
        if (handlers.onPhase) {
          handlers.onPhase(data.phase);
        }
        return undefined;
      case 'tool':
        if (handlers.onTool) {
          handlers.onTool(data.tool, data.round);
        }
        return undefined;
      case 'delta':
        if (handlers.onDelta) {
          handlers.onDelta(data.text, data.round);
        }
        return undefined;
      case 'done':
        return data;
      case 'error':
        throw new AiAssistantApiError({
          status: (data.error && data.error.status) || 0,
          code: 'server_error',
          detail: data.error && data.error.detail,
        });
      default:
        return undefined;
    }
  }

  /**
   * Olvida una conversación en el servidor.
   *
   * @param {string} sessionId
   * @returns {Promise<*>}
   * @api
   */
  forgetSession(sessionId) {
    return this.request_('DELETE', `/sessions/${encodeURIComponent(sessionId)}`);
  }

  /**
   * Geometría de un resultado (EPSG:4326), tal cual la calculó el servicio.
   * Caduca una hora después de haberse calculado (ver /ask).
   *
   * @param {string} artifactId Uno de los artifact_ids de una respuesta de ask().
   * @returns {Promise<*>} El servicio la describe como "string" en su
   *   contrato; se devuelve el cuerpo ya deserializado tal cual llega,
   *   sin asumir más estructura de la que documenta el servicio.
   * @api
   */
  getArtifactGeometry(artifactId) {
    return this.request_('GET', `/artifacts/${encodeURIComponent(artifactId)}`);
  }

  /**
   * Procedencia de un resultado (servicio, capa, filtro y resumen), sin
   * descargar su geometría.
   *
   * @param {string} artifactId
   * @returns {Promise<ArtifactMeta>}
   * @api
   */
  getArtifactMeta(artifactId) {
    return this.request_('GET', `/artifacts/${encodeURIComponent(artifactId)}/meta`);
  }

  /**
   * Comprueba el estado del servicio.
   *
   * @returns {Promise<{status: string, service: string, version: string}>}
   * @api
   */
  health() {
    return this.request_('GET', '/health');
  }

  /**
   * @private
   * @param {string} method
   * @param {string} path Ruta relativa a baseUrl, empezando por "/".
   * @param {Object} [body] Cuerpo a enviar como JSON.
   * @returns {Promise<*>}
   */
  async request_(method, path, body) {
    let response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (networkError) {
      throw AiAssistantApiError.networkError(networkError);
    }

    const data = await this.parseJsonBody_(response);

    if (!response.ok) {
      throw AiAssistantApiError.fromResponse(response.status, data);
    }

    return data;
  }

  /**
   * @private
   * @param {Response} response
   * @returns {Promise<*>}
   */
  async parseJsonBody_(response) {
    const text = await response.text();
    if (!text) {
      return null;
    }
    try {
      return JSON.parse(text);
    } catch (parseError) {
      return null;
    }
  }
}
