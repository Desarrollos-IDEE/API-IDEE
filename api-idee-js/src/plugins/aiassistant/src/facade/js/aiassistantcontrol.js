/**
 * @module IDEE/control/AIAssistantControl
 */

import AIAssistantImplControl from 'impl/aiassistantcontrol';
import template from 'templates/aiassistant';
import { getValue } from './i18n/language';
import AiAssistantApiClient, { parseArtifactGeometry } from './api/AiAssistantApiClient';

const getThemeColors = () => {
  const { token, activeTOKEN } = IDEE.config;
  const colors = (token && token[activeTOKEN] && token[activeTOKEN].color) || {};
  return {
    primary: colors.primary,
    primary_dark: colors.primary_dark,
  };
};

export default class AIAssistantControl extends IDEE.Control {
  /**
   * @classdesc
   * Control que muestra un panel de chat para interactuar con un asistente de IA.
   *
   * @constructor
   * @extends {IDEE.Control}
   * @param {Object} [options]
   * @param {string} [options.tooltip]
   * @param {string} [options.position]
   * @param {number} [options.order]
   * @param {string} [options.serviceUrl] URL base del servicio del asistente.
   * @api stable
   */
  constructor(options = {}) {
    if (IDEE.utils.isUndefined(AIAssistantImplControl)
      || (IDEE.utils.isObject(AIAssistantImplControl)
      && IDEE.utils.isNullOrEmpty(Object.keys(AIAssistantImplControl)))) {
      IDEE.exception(getValue('exception.impl'));
    }
    const impl = new AIAssistantImplControl();
    super(AIAssistantControl.NAME, impl, options);

    /**
     * Cliente REST del servicio de IA. Toda la lógica de peticiones/parseo
     * vive fuera de esta clase (en ./api), sin dependencias de IDEE.
     * @private
     */
    this.apiClient_ = new AiAssistantApiClient({ baseUrl: options.serviceUrl });

    /**
     * Identificador de conversación devuelto por el servicio. Se reenvía en
     * cada pregunta para que el agente mantenga el contexto.
     * @private
     * @type {string|null}
     */
    this.sessionId_ = null;

    /**
     * artifact_ids de la última respuesta (resultados geográficos
     * disponibles para pedir su geometría/procedencia).
     * @private
     * @type {string[]}
     */
    this.lastArtifactIds_ = [];

    /**
     * Datos de cada tarjeta de resultados del chat, para poder trasladarlas a
     * otra instancia (cambio de implementación).
     * @private
     * @type {WeakMap<HTMLElement, {meta: Object, layerTitle: string}>}
     */
    this.metaByElement_ = new WeakMap();

    /**
     * Conversación recibida de la instancia anterior, que se pinta al crear la vista.
     * @private
     * @type {Object|null}
     */
    this.restoredConversation_ = null;

    this.messagesElement_ = null;
    this.inputElement_ = null;
    this.isComposing_ = false;
  }

  /**
   * Cierra en el servicio la sesión de una conversación exportada.
   *
   * @public
   * @function
   * @param {Object} conversation Conversación de detachConversation().
   * @param {string} [serviceUrl] URL base del servicio.
   * @api
   */
  static forgetSession(conversation, serviceUrl) {
    if (conversation && conversation.sessionId) {
      new AiAssistantApiClient({ baseUrl: serviceUrl })
        .forgetSession(conversation.sessionId).catch(() => {});
    }
  }

  /**
   * Exporta la conversación (sesión, mensajes, tarjetas de resultados, modo
   * stream y texto sin enviar) y la desvincula del control, de modo que al
   * destruirlo no se cierre la sesión en el servicio.
   * Los mensajes pendientes ("escribiendo...") no se exportan.
   *
   * @public
   * @function
   * @returns {Object} Conversación.
   * @api
   */
  detachConversation() {
    const entries = [];
    if (this.messagesElement_) {
      this.messagesElement_.querySelectorAll('.m-aiassistant-message').forEach((element) => {
        const meta = this.metaByElement_.get(element);
        if (meta) {
          entries.push({ type: 'meta', ...meta });
        } else if (!element.classList.contains('m-aiassistant-message-pending')) {
          entries.push({
            type: 'message',
            role: element.classList.contains('m-aiassistant-message-user') ? 'user' : 'assistant',
            text: element.dataset.text || '',
            error: element.classList.contains('m-aiassistant-message-error'),
          });
        }
      });
    }
    const conversation = {
      sessionId: this.sessionId_,
      lastArtifactIds: this.lastArtifactIds_,
      entries,
      streamMode: this.isStreamModeEnabled_(),
      draft: this.inputElement_ ? this.inputElement_.value : '',
    };
    this.sessionId_ = null;
    return conversation;
  }

  /**
   * Continúa una conversación exportada por otra instancia. Debe llamarse antes
   * de crear la vista.
   *
   * @public
   * @function
   * @param {Object} conversation Conversación de detachConversation().
   * @api
   */
  restoreConversation(conversation) {
    if (!conversation) {
      return;
    }
    this.restoredConversation_ = conversation;
    this.sessionId_ = conversation.sessionId || null;
    this.lastArtifactIds_ = conversation.lastArtifactIds || [];
  }

  /**
   * Pinta en el chat la conversación restaurada.
   *
   * @private
   * @function
   * @param {Object} conversation
   */
  renderConversation_(conversation) {
    (conversation.entries || []).forEach((entry) => {
      if (entry.type === 'meta') {
        this.addArtifactMetaMessage_(entry.meta, entry.layerTitle);
      } else {
        const element = this.addMessage(entry.text, entry.role);
        element.classList.toggle('m-aiassistant-message-error', !!entry.error);
      }
    });
    this.streamCheckboxElement_.checked = !!conversation.streamMode;
    this.inputElement_.value = conversation.draft || '';

    // La vista se pinta después (y quizá con el panel cerrado): en cuanto el chat
    // tenga tamaño, se baja al último mensaje. La caja de texto conserva su altura
    // por defecto hasta que se escriba (medida durante el despliegue del panel,
    // con un ancho provisional, saldría más alta de lo necesario).
    const messages = this.messagesElement_;
    const observer = new window.ResizeObserver(() => {
      if (messages.clientHeight > 0) {
        observer.disconnect();
        messages.scrollTop = messages.scrollHeight;
      }
    });
    observer.observe(messages);
  }

  /**
   * Crea la vista del control
   *
   * @public
   * @function
   * @param {IDEE.Map} map mapa donde se añadirá el control
   * @api stable
   */
  createView(map) {
    this.map = map;
    if (this.view_ && this.view_.parentNode) {
      this.view_.parentNode.removeChild(this.view_);
    }
    return new Promise((success) => {
      const html = IDEE.template.compileSync(template, {
        vars: {
          translations: {
            placeholder: getValue('placeholder'),
            newConversation: getValue('newConversation'),
            streamMode: getValue('streamMode'),
          },
        },
      });

      this.messagesElement_ = html.querySelector('#m-aiassistant-messages');
      this.inputElement_ = html.querySelector('#m-aiassistant-input');
      this.newConversationElement_ = html.querySelector('#m-aiassistant-new-conversation');
      this.streamCheckboxElement_ = html.querySelector('#m-aiassistant-stream');

      this.newConversationElement_.addEventListener('click', () => this.onNewConversationClick_());

      this.inputElement_.addEventListener('compositionstart', () => {
        this.isComposing_ = true;
      });
      this.inputElement_.addEventListener('compositionend', () => {
        this.isComposing_ = false;
      });
      this.inputElement_.addEventListener('keydown', (evt) => {
        if (evt.key === 'Enter' && !evt.shiftKey && !this.isComposing_) {
          evt.preventDefault();
          this.onSendClick_();
        }
      });
      this.inputElement_.addEventListener('input', () => this.resizeInput_());

      if (this.restoredConversation_) {
        this.renderConversation_(this.restoredConversation_);
        this.restoredConversation_ = null;
      } else {
        this.checkHealth_();
      }

      this.view_ = html;
      success(html);
    });
  }

  /**
   * Gestiona el envío de un mensaje escrito por el usuario
   *
   * @private
   * @function
   */
  onSendClick_() {
    const text = this.inputElement_.value.trim();
    if (IDEE.utils.isNullOrEmpty(text) || this.waitingResponse_) {
      return;
    }

    this.addMessage(text, 'user');
    this.inputElement_.value = '';
    this.resizeInput_();

    this.requestAssistantResponse_(text);
  }

  /**
   * Empieza una conversación nueva: olvida la sesión actual en el servidor,
   * limpia el chat y reinicia el estado local.
   *
   * @private
   * @function
   */
  onNewConversationClick_() {
    if (this.sessionId_) {
      this.apiClient_.forgetSession(this.sessionId_).catch(() => {});
    }
    this.sessionId_ = null;
    this.lastArtifactIds_ = [];
    this.waitingResponse_ = false;
    this.messagesElement_.querySelectorAll('.m-aiassistant-message, .m-aiassistant-meta')
      .forEach((element) => element.remove());
    this.inputElement_.value = '';
    this.resizeInput_();
    this.checkHealth_();
  }

  /**
   * Comprueba el estado del servicio (GET /health) al inicializar el
   * control y muestra el resultado en el chat.
   *
   * @private
   * @function
   */
  checkHealth_() {
    const pendingMessage = this.addMessage(getValue('checkingHealth'), 'assistant', { pending: true });

    this.apiClient_.health()
      .then((response) => {
        const text = getValue('healthOk')
          .replace('{service}', response.service)
          .replace('{version}', response.version);
        this.updateMessage_(pendingMessage, text, { pending: false });
      })
      .catch((error) => {
        // eslint-disable-next-line no-console
        console.error('[AIAssistant] El servicio de IA no responde a /health', error);
        const errorText = this.getErrorMessage_(error);
        this.updateMessage_(pendingMessage, errorText, { pending: false, error: true });
      });
  }

  /**
   * Envía la pregunta al servicio de IA y muestra la respuesta (o el error)
   * en la conversación.
   *
   * @private
   * @function
   * @param {string} question texto escrito por el usuario
   */
  requestAssistantResponse_(question) {
    this.waitingResponse_ = true;
    const pendingMessage = this.addMessage(getValue('thinking'), 'assistant', { pending: true });

    const onSuccess = (response) => {
      this.sessionId_ = response.session_id || this.sessionId_;
      this.lastArtifactIds_ = response.artifact_ids || [];
      this.updateMessage_(pendingMessage, response.answer, { pending: false });
      // No se espera a que terminen: la respuesta de texto ya se puede
      // mostrar sin depender de que lleguen los metadatos.
      this.showArtifactMetas_(this.lastArtifactIds_, response.trace);
    };

    const onError = (error) => {
      // eslint-disable-next-line no-console
      console.error('[AIAssistant] Error al preguntar al asistente', error);
      const errorText = this.getErrorMessage_(error);
      this.updateMessage_(pendingMessage, errorText, { pending: false, error: true });
    };

    const request = this.isStreamModeEnabled_()
      ? this.askStream_(question, pendingMessage)
      : this.apiClient_.ask(question, this.sessionId_);

    request
      .then(onSuccess)
      .catch(onError)
      .finally(() => {
        this.waitingResponse_ = false;
      });
  }

  /**
   * Pregunta al asistente en modo streaming, mostrando el texto de la
   * respuesta en el mensaje pendiente según van llegando sus fragmentos.
   *
   * @private
   * @function
   * @param {string} question
   * @param {HTMLElement} pendingMessage
   * @returns {Promise<import('./api/AiAssistantApiClient').AskResponse>}
   */
  askStream_(question, pendingMessage) {
    let streamedText = '';
    let receivingAnswer = false;

    return this.apiClient_.askStream(question, this.sessionId_, {
      onDelta: (text) => {
        if (!receivingAnswer) {
          receivingAnswer = true;
          streamedText = '';
        }
        streamedText += text;
        this.updateMessage_(pendingMessage, streamedText, { pending: true });
      },
    });
  }

  /**
   * Indica si el usuario ha marcado el modo de respuesta en streaming.
   *
   * @private
   * @function
   * @returns {boolean}
   */
  isStreamModeEnabled_() {
    return !!(this.streamCheckboxElement_ && this.streamCheckboxElement_.checked);
  }

  /**
   * Muestra un mensaje de "obteniendo datos adicionales..." mientras pide
   * los metadatos (procedencia) de cada artifact_id recibido en una
   * respuesta de ask(), y los va mostrando en el chat, cada uno con un
   * enlace para descargar y pintar su geometría bajo demanda.
   *
   * @private
   * @function
   * @param {string[]} artifactIds
   * @param {Array<Object>} [trace] traza de la respuesta, de donde se saca el título
   * @returns {Promise<void>}
   */
  showArtifactMetas_(artifactIds, trace) {
    if (!artifactIds || artifactIds.length === 0) {
      return Promise.resolve();
    }

    const pendingMessage = this.addMessage(getValue('fetchingMeta'), 'assistant', { pending: true });

    const requests = artifactIds.map((artifactId) => this.apiClient_.getArtifactMeta(artifactId)
      .then((meta) => this.addArtifactMetaMessage_(meta, this.getArtifactTitle_(artifactId, trace)))
      .catch((error) => {
        // eslint-disable-next-line no-console
        console.error(`[AIAssistant] Error al obtener los metadatos de ${artifactId}`, error);
      }));

    return Promise.all(requests).then(() => {
      pendingMessage.remove();
    });
  }

  /**
   * Título legible de un resultado: título (o id limpio) del dataset
   * consultado, sacado de la traza de la respuesta de ask().
   *
   * @private
   * @param {string} artifactId
   * @param {Array<Object>} [trace]
   * @returns {string}
   */
  getArtifactTitle_(artifactId, trace) {
    const steps = Array.isArray(trace) ? trace : [];
    const titles = {};
    steps.forEach((step) => {
      const result = step.result || {};
      const datasets = [].concat(
        ...(result.searches || []).map((search) => search.datasets || []),
        result.datasets || [],
      );
      datasets.forEach((dataset) => {
        const id = dataset.dataset_id || dataset.name;
        if (id && dataset.title) {
          titles[id] = dataset.title;
        }
      });
    });

    const sqlStep = steps.find((step) => step.tool === 'run_sql'
      && step.result && step.result.artifact_id === artifactId);
    const tables = (sqlStep && sqlStep.arguments && sqlStep.arguments.tables) || [];
    const names = [];
    tables.forEach((table) => {
      const id = table.dataset_id;
      const name = titles[id] || (id && String(id).replace(/[_-]+/g, ' ').trim());
      if (name && !names.includes(name)) {
        names.push(name);
      }
    });

    if (names.length === 0) {
      return getValue('meta.defaultTitle');
    }
    const title = names.join(' + ');
    return title.charAt(0).toUpperCase() + title.slice(1);
  }

  /**
   * Añade al chat una tarjeta con la procedencia de un resultado
   * (servicio/capa/nº de resultados) y un enlace para descargar y pintar
   * su geometría en una capa vectorial nueva.
   *
   * @private
   * @function
   * @param {import('./api/AiAssistantApiClient').ArtifactMeta} meta
   * @param {string} layerTitle
   */
  addArtifactMetaMessage_(meta, layerTitle) {
    if (!meta.feature_count) {
      return;
    }

    const messageElement = document.createElement('div');
    messageElement.classList.add('m-aiassistant-message', 'm-aiassistant-message-assistant', 'm-aiassistant-meta');

    const title = document.createElement('div');
    title.classList.add('m-aiassistant-meta-title');
    title.innerText = layerTitle;
    messageElement.appendChild(title);

    const list = document.createElement('ul');
    list.classList.add('m-aiassistant-meta-list');
    [
      [getValue('meta.count'), meta.feature_count],
      [getValue('meta.created'), this.formatDate_(meta.created_at)],
    ].forEach(([label, value]) => {
      const item = document.createElement('li');
      item.innerText = `${label}: ${value}`;
      list.appendChild(item);
    });
    messageElement.appendChild(list);

    const actions = document.createElement('div');
    actions.classList.add('m-aiassistant-meta-actions');

    const link = document.createElement('button');
    link.type = 'button';
    link.classList.add('m-aiassistant-meta-download');
    link.innerText = getValue('meta.download');
    link.dataset.label = link.innerText;
    link.addEventListener('click', () => this.onDownloadGeometryClick_(meta.artifact_id, link, layerTitle));
    actions.appendChild(link);

    const detailsPanel = document.createElement('div');
    detailsPanel.classList.add('m-aiassistant-meta-details');
    detailsPanel.hidden = true;
    messageElement.appendChild(actions);
    messageElement.appendChild(detailsPanel);

    const detailsToggle = document.createElement('button');
    detailsToggle.type = 'button';
    detailsToggle.classList.add('m-aiassistant-meta-details-toggle');
    detailsToggle.innerText = getValue('meta.detailsShow');
    detailsToggle.addEventListener('click', () => this.onToggleDetailsClick_(meta.artifact_id, detailsToggle, detailsPanel, layerTitle));
    actions.appendChild(detailsToggle);

    this.metaByElement_.set(messageElement, { meta, layerTitle });
    this.messagesElement_.appendChild(messageElement);
    this.messagesElement_.scrollTop = this.messagesElement_.scrollHeight;
  }

  /**
   * Expande o contrae el panel de detalle de cada resultado de un artifact,
   * pidiendo su geometría (con las propiedades de cada feature) la primera
   * vez que se abre y reutilizándola en las siguientes.
   *
   * @private
   * @function
   * @param {string} artifactId
   * @param {HTMLButtonElement} toggleButton
   * @param {HTMLElement} detailsPanel
   * @param {string} layerTitle nombre legible de la capa
   */
  onToggleDetailsClick_(artifactId, toggleButton, detailsPanel, layerTitle) {
    const panel = detailsPanel;
    const button = toggleButton;

    if (!panel.hidden) {
      panel.hidden = true;
      button.innerText = getValue('meta.detailsShow');
      return;
    }

    if (panel.childElementCount > 0) {
      panel.hidden = false;
      button.innerText = getValue('meta.detailsHide');
      this.scrollActionsIntoView_(button);
      return;
    }

    button.disabled = true;
    button.innerText = getValue('meta.detailsLoading');

    this.apiClient_.getArtifactGeometry(artifactId)
      .then((raw) => {
        const geojson = parseArtifactGeometry(raw);
        const features = (geojson && geojson.features) || [];
        features.forEach((feature, index) => {
          this.addFeatureCard_(panel, artifactId, feature, index, layerTitle);
        });
        panel.hidden = false;
        button.innerText = getValue('meta.detailsHide');
        button.disabled = false;
        this.scrollActionsIntoView_(button);
      })
      .catch((error) => {
        // eslint-disable-next-line no-console
        console.error(`[AIAssistant] Error al obtener el detalle de ${artifactId}`, error);
        button.innerText = getValue('meta.detailsShow');
        button.disabled = false;
      });
  }

  /**
   * Desplaza el contenedor de mensajes hasta que la fila de acciones
   * ("Añadir al mapa" / "Ocultar detalle") quede justo arriba, visible, para
   * que el panel de tarjetas recién abierto se vea a partir de ahí.
   *
   * @private
   * @function
   * @param {HTMLButtonElement} toggleButton
   */
  scrollActionsIntoView_(toggleButton) {
    const actions = toggleButton.parentElement;
    if (!actions) {
      return;
    }
    const container = this.messagesElement_;
    const offset = actions.getBoundingClientRect().top - container.getBoundingClientRect().top;
    container.scrollTop += offset - 8;
  }

  /**
   * Crea la tarjeta de un feature individual dentro del panel de detalle,
   * con sus propiedades y un botón para añadir solo esa geometría al mapa.
   *
   * @private
   * @function
   * @param {HTMLElement} panel
   * @param {string} artifactId
   * @param {Object} feature Feature GeoJSON
   * @param {number} index posición dentro del artifact
   * @param {string} layerTitle nombre legible de la capa
   */
  addFeatureCard_(panel, artifactId, feature, index, layerTitle) {
    const card = document.createElement('div');
    card.classList.add('m-aiassistant-feature-card');

    const props = (feature && feature.properties) || {};
    const list = document.createElement('ul');
    list.classList.add('m-aiassistant-feature-props');
    const entries = Object.entries(props);
    if (entries.length === 0) {
      const item = document.createElement('li');
      item.innerText = `#${index + 1}`;
      list.appendChild(item);
    } else {
      entries.forEach(([key, value]) => {
        const item = document.createElement('li');
        const keyElement = document.createElement('span');
        keyElement.classList.add('m-aiassistant-feature-prop-key');
        keyElement.innerText = `${key}: `;
        const valueElement = document.createElement('span');
        valueElement.classList.add('m-aiassistant-feature-prop-value');
        valueElement.innerText = `${value}`;
        item.appendChild(keyElement);
        item.appendChild(valueElement);
        list.appendChild(item);
      });
    }
    card.appendChild(list);

    const addButton = document.createElement('button');
    addButton.type = 'button';
    addButton.classList.add('m-aiassistant-feature-add');
    addButton.innerText = getValue('meta.download');
    addButton.dataset.label = addButton.innerText;
    addButton.addEventListener('click', () => this.onAddFeatureClick_(artifactId, feature, index, addButton, layerTitle));
    card.appendChild(addButton);

    panel.appendChild(card);
  }

  /**
   * Añade al mapa la geometría de un único feature, en una capa propia.
   *
   * @private
   * @function
   * @param {string} artifactId
   * @param {Object} feature
   * @param {number} index
   * @param {HTMLButtonElement} button
   * @param {string} layerTitle nombre legible de la capa
   */
  onAddFeatureClick_(artifactId, feature, index, button, layerTitle) {
    if (button.disabled) {
      return;
    }
    const btn = button;
    btn.disabled = true;
    btn.innerText = getValue('meta.downloading');

    try {
      this.addGeoJSONLayer_(`${layerTitle} #${index + 1}`, {
        type: 'FeatureCollection',
        features: [feature],
      });
      this.resetButtonAfterAdd_(btn);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(`[AIAssistant] Error al añadir el feature ${index} de ${artifactId}`, error);
      btn.innerText = getValue('meta.downloadError');
      btn.disabled = false;
    }
  }

  /**
   * Descarga la geometría de un artifact_id y la pinta en una capa
   * vectorial nueva del mapa.
   *
   * @private
   * @function
   * @param {string} artifactId
   * @param {HTMLButtonElement} button botón pulsado, para reflejar el estado
   * @param {string} layerTitle nombre legible de la capa
   */
  onDownloadGeometryClick_(artifactId, button, layerTitle) {
    if (button.disabled) {
      return;
    }
    const btn = button;
    btn.disabled = true;
    btn.innerText = getValue('meta.downloading');

    this.apiClient_.getArtifactGeometry(artifactId)
      .then((raw) => {
        const geojson = parseArtifactGeometry(raw);
        if (IDEE.utils.isNullOrEmpty(geojson)) {
          throw new Error('empty_geometry');
        }
        this.addGeoJSONLayer_(layerTitle, geojson);
        this.resetButtonAfterAdd_(btn);
      })
      .catch((error) => {
        // eslint-disable-next-line no-console
        console.error(`[AIAssistant] Error al obtener la geometría de ${artifactId}`, error);
        btn.innerText = getValue('meta.downloadError');
        btn.disabled = false;
      });
  }

  /**
   * Muestra brevemente la confirmación de "añadido al mapa" y reactiva el
   * botón después, para poder volver a pulsarlo y añadir la capa de nuevo.
   *
   * @private
   * @function
   * @param {HTMLButtonElement} button
   */
  resetButtonAfterAdd_(button) {
    const btn = button;
    btn.innerText = getValue('meta.added');
    setTimeout(() => {
      btn.innerText = btn.dataset.label;
      btn.disabled = false;
    }, 1000);
  }

  getLayerStyle_() {
    const { primary, primary_dark: primaryDark } = getThemeColors();
    return new IDEE.style.Generic({
      point: {
        radius: 7,
        fill: { color: primary, opacity: 0.8 },
        stroke: { color: primaryDark, width: 2 },
      },
      line: {
        stroke: { color: primaryDark, width: 3 },
      },
      polygon: {
        fill: { color: primary, opacity: 0.35 },
        stroke: { color: primaryDark, width: 2 },
      },
    });
  }

  /**
   * Añade una capa vectorial GeoJSON al mapa y encuadra la vista a su extensión.
   * El encuadre depende de la implementación (2D o 3D), por eso lo hace el impl.
   *
   * @private
   * @function
   * @param {string} name
   * @param {Object} geojson
   */
  addGeoJSONLayer_(name, geojson) {
    const style = this.getLayerStyle_();
    const layer = new IDEE.layer.GeoJSON({ name, source: geojson }, style ? { style } : {});
    this.map.addLayers(layer);
    this.getImpl().zoomToLayer(layer);
  }

  /**
   * Formatea una fecha ISO 8601 para mostrarla en el chat
   *
   * @private
   * @function
   * @param {string} isoDate
   * @returns {string}
   */
  formatDate_(isoDate) {
    const date = new Date(isoDate);
    return Number.isNaN(date.getTime()) ? isoDate : date.toLocaleString();
  }

  /**
   * Traduce un AiAssistantApiError a un mensaje legible para el usuario
   *
   * @private
   * @function
   * @param {import('./api/AiAssistantApiError').default} error
   * @returns {string}
   */
  getErrorMessage_(error) {
    const messagesByCode = {
      network_error: getValue('error.network'),
      unauthorized: getValue('error.unauthorized'),
      validation_error: getValue('error.validation'),
      bad_request: getValue('error.validation'),
      server_error: getValue('error.server'),
    };
    return (error && messagesByCode[error.code]) || getValue('error.generic');
  }

  /**
   * Ajusta automáticamente la altura del textarea de entrada a su contenido
   *
   * @private
   * @function
   */
  resizeInput_() {
    this.inputElement_.style.height = 'auto';
    // Sin pintar (vista aún fuera del DOM o panel cerrado) scrollHeight es 0
    if (this.inputElement_.scrollHeight > 0) {
      this.inputElement_.style.height = `${this.inputElement_.scrollHeight}px`;
    }
  }

  /**
   * Añade un mensaje al histórico de la conversación
   *
   * @public
   * @function
   * @param {string} text contenido del mensaje
   * @param {string} role 'user' o 'assistant'
   * @param {Object} [options]
   * @param {boolean} [options.pending] marca el mensaje como "escribiendo..."
   * @returns {HTMLElement} el elemento del mensaje, por si se quiere actualizar luego
   * @api
   */
  addMessage(text, role, options = {}) {
    const messageElement = document.createElement('div');
    messageElement.classList.add('m-aiassistant-message', `m-aiassistant-message-${role}`);
    if (options.pending) {
      messageElement.classList.add('m-aiassistant-message-pending');
    }
    this.setMessageContent_(messageElement, text, !!options.pending);
    this.messagesElement_.appendChild(messageElement);
    this.messagesElement_.scrollTop = this.messagesElement_.scrollHeight;
    return messageElement;
  }

  /**
   * Actualiza el contenido de un mensaje ya insertado (p.ej. para sustituir
   * el "escribiendo..." por la respuesta real)
   *
   * @private
   * @function
   * @param {HTMLElement} messageElement
   * @param {string} text
   * @param {Object} [options]
   * @param {boolean} [options.pending]
   * @param {boolean} [options.error]
   */
  updateMessage_(messageElement, text, options = {}) {
    const element = messageElement;
    this.setMessageContent_(element, text, !!options.pending);
    element.classList.toggle('m-aiassistant-message-pending', !!options.pending);
    element.classList.toggle('m-aiassistant-message-error', !!options.error);
    this.messagesElement_.scrollTop = this.messagesElement_.scrollHeight;
  }

  /**
   * Rellena un mensaje con su texto y, si está pendiente, un indicador de
   * "escribiendo" (tres puntos animados) sutil junto al texto.
   *
   * @private
   * @function
   * @param {HTMLElement} messageElement
   * @param {string} text
   * @param {boolean} pending
   */
  setMessageContent_(messageElement, text, pending) {
    const element = messageElement;
    element.innerText = '';
    // Texto original (innerText convierte los saltos de línea en <br>)
    element.dataset.text = text;

    const label = document.createElement('span');
    label.innerText = text;
    element.appendChild(label);

    if (pending) {
      const dots = document.createElement('span');
      dots.classList.add('m-aiassistant-typing');
      dots.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 3; i += 1) {
        dots.appendChild(document.createElement('span'));
      }
      element.appendChild(dots);
    }
  }

  /**
   * Compara dos controles
   *
   * @public
   * @function
   * @param {IDEE.Control} control control para comparar
   * @api stable
   */
  equals(control) {
    return control instanceof AIAssistantControl;
  }

  /**
   * Elimina el control. Si hay una conversación abierta, avisa al servicio
   * para que la olvide (sin bloquear el cierre por ello).
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    if (this.sessionId_) {
      this.apiClient_.forgetSession(this.sessionId_).catch(() => {});
      this.sessionId_ = null;
    }
    [this.getElement(), this.view_].forEach((element) => {
      if (element && element.parentNode) {
        element.parentNode.removeChild(element);
      }
    });
    this.view_ = null;
    this.messagesElement_ = null;
    this.inputElement_ = null;
    super.destroy();
  }
}

/**
 * Nombre del control
 * @const
 * @type {string}
 * @public
 * @api
 */
AIAssistantControl.NAME = 'AIAssistant';
