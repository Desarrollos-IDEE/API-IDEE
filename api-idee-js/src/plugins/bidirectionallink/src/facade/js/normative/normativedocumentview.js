/**
 * Presentación del panel: estados, avisos, barra de resultados y documento normativo ya
 * sanitizado. Todo el texto se escribe con textContent; el HTML de la normativa solo
 * entra como fragmento DOM reconstruido por el sanitizador.
 */
import { ID_ATTRIBUTE, HREF_ATTRIBUTE } from './htmlallowlistsanitizer';

/** Identificador de artículo en el HTML: articleN, con N = article_id. */
const ARTICLE_ID = /^article(\d+)$/;

/** Bloque de un artículo. */
const ARTICLE_CLASS = 'm-bidirectionallink-article';

/** Encabezado de un artículo. */
const HEADING_CLASS = 'm-bidirectionallink-article-heading';

/** Artículo con geometrías vinculadas. */
const LINKED_CLASS = 'm-bidirectionallink-article-linked';

/** Artículo vinculado a la selección actual. */
export const ACTIVE_CLASS = 'm-bidirectionallink-article-active';

/** Celda vacía de una tabla, usada como sangría en el documento. */
const EMPTY_CELL_CLASS = 'm-bidirectionallink-empty-cell';

/** Atributo con el identificador de artículo de bloques y botones. */
const ARTICLE_ATTRIBUTE = 'data-bl-article';

/** Atributo con la acción de un botón. */
const ACTION_ATTRIBUTE = 'data-bl-action';

/**
 * Identificador de artículo de un id del HTML.
 * @param {String} value Valor de data-bl-id.
 * @returns {Number|null} Identificador o null.
 */
export const articleIdOf = (value) => {
  const match = ARTICLE_ID.exec(value || '');
  return match ? Number(match[1]) : null;
};

/**
 * Vista del panel.
 */
export default class NormativeDocumentView {
  /**
   * @param {HTMLElement} root Raíz de la plantilla del panel.
   * @param {Object} handlers Acciones del usuario.
   * @param {function(Number): void} handlers.onActivateArticle Activa un artículo.
   * @param {function(): void} handlers.onClear Limpia la selección.
   * @param {function(): void} handlers.onCenter Centra el mapa en lo resaltado.
   * @param {function(Number): void} [handlers.onSelectPackage] Elige el paquete cuya
   * normativa se muestra, por su orden de llegada.
   * @param {function(String, Object=): String} translate Texto traducido con variables.
   */
  constructor(root, handlers, translate) {
    this.root_ = root;
    this.handlers_ = handlers;
    this.translate_ = translate;
    this.parts_ = ['selector', 'package', 'status', 'notices', 'result', 'document']
      .reduce((parts, role) => ({ ...parts, [role]: root.querySelector(`[data-bl-role="${role}"]`) }), {});

    /**
     * Desplegable de paquetes.
     * @private
     * @type {HTMLSelectElement|null}
     */
    this.packageSelect_ = this.parts_.selector ? this.parts_.selector.querySelector('select') : null;

    /**
     * Bloques de los artículos del documento, por identificador.
     * @private
     * @type {Map<Number, {block: HTMLElement, heading: HTMLElement}>}
     */
    this.articles_ = new Map();

    this.onClick_ = (event) => this.handleClick_(event);
    this.onKeyDown_ = (event) => this.handleKeyDown_(event);
    this.onSelectChange_ = () => this.handleSelectChange_();
    root.addEventListener('click', this.onClick_);
    root.addEventListener('keydown', this.onKeyDown_);
    if (this.packageSelect_) {
      this.packageSelect_.addEventListener('change', this.onSelectChange_);
    }
  }

  /**
   * Muestra el selector de paquetes. Sin opciones se oculta; con paquete activo, el
   * selector sustituye a su nombre; sin paquete activo, la primera opción invita a
   * elegir uno.
   * @param {Array<{value: Number, label: String}>} options Paquetes que se pueden elegir.
   * @param {Number|null} selected Orden de llegada del paquete activo, o null si no hay.
   */
  setPackages(options, selected) {
    const visible = this.packageSelect_ !== null && options.length > 0;
    if (this.parts_.selector) {
      this.parts_.selector.hidden = !visible;
    }
    this.parts_.package.hidden = visible && selected !== null;
    if (this.packageSelect_) {
      this.packageSelect_.replaceChildren();
    }
    if (visible && selected === null) {
      const placeholder = this.create_('option', this.translate_('selector.placeholder'));
      placeholder.value = '';
      placeholder.disabled = true;
      placeholder.selected = true;
      this.packageSelect_.append(placeholder);
    }
    if (visible) {
      options.forEach(({ value, label }) => {
        const option = this.create_('option', label);
        option.value = String(value);
        option.selected = value === selected;
        this.packageSelect_.append(option);
      });
    }
  }

  /**
   * Comunica el paquete elegido en el selector.
   * @private
   */
  handleSelectChange_() {
    const value = this.packageSelect_.value;
    if (value !== '' && typeof this.handlers_.onSelectPackage === 'function') {
      this.handlers_.onSelectPackage(Number(value));
    }
  }

  /**
   * Crea un elemento con texto.
   * @private
   * @param {String} tag Etiqueta.
   * @param {String} [text] Texto.
   * @param {String} [className] Clase.
   * @returns {HTMLElement} Elemento.
   */
  create_(tag, text, className) {
    const element = this.root_.ownerDocument.createElement(tag);
    if (text !== undefined) {
      element.textContent = text;
    }
    if (className) {
      element.className = className;
    }
    return element;
  }

  /**
   * Crea un botón de acción.
   * @private
   * @param {String} action Acción.
   * @param {String} text Texto.
   * @param {String} className Clase.
   * @param {Number} [articleId] Artículo.
   * @returns {HTMLButtonElement} Botón.
   */
  createButton_(action, text, className, articleId) {
    const button = this.create_('button', text, className);
    button.type = 'button';
    button.setAttribute(ACTION_ATTRIBUTE, action);
    if (articleId !== undefined) {
      button.setAttribute(ARTICLE_ATTRIBUTE, String(articleId));
    }
    return button;
  }

  /**
   * Crea un enlace de acción (p. ej. ir a un artículo de la barra de resultados).
   * @private
   * @param {String} action Acción.
   * @param {String} text Texto.
   * @param {Number} articleId Artículo.
   * @returns {HTMLAnchorElement} Enlace.
   */
  createLink_(action, text, articleId) {
    const link = this.create_('a', text, 'm-bidirectionallink-link');
    link.setAttribute('href', '#');
    link.setAttribute(ACTION_ATTRIBUTE, action);
    link.setAttribute(ARTICLE_ATTRIBUTE, String(articleId));
    return link;
  }

  /**
   * Escribe el estado y el nombre del paquete.
   * @private
   * @param {String} packageName Nombre del paquete.
   * @param {String} status Texto de estado.
   * @param {Boolean} [isError] Indica si el estado es un error.
   */
  setStatus_(packageName, status, isError = false) {
    this.parts_.package.textContent = packageName || '';
    this.parts_.status.textContent = status || '';
    this.parts_.status.classList.toggle('m-bidirectionallink-error', isError);
  }

  /**
   * Vacía avisos, resultados y documento.
   * @private
   */
  reset_() {
    this.articles_.clear();
    this.setNotices([]);
    this.clearResult();
    this.parts_.document.replaceChildren();
  }

  /**
   * Estado sin paquete activo.
   */
  showEmpty() {
    this.reset_();
    this.setStatus_('', this.translate_('empty'));
  }

  /**
   * Estado de lectura del paquete.
   * @param {String} packageName Nombre del paquete.
   */
  showLoading(packageName) {
    this.reset_();
    this.setStatus_(packageName, this.translate_('loading'));
  }

  /**
   * Error que impide mostrar la normativa. Conserva los avisos ya escritos.
   * @param {String} packageName Nombre del paquete.
   * @param {String} message Mensaje.
   */
  showError(packageName, message) {
    this.articles_.clear();
    this.clearResult();
    this.parts_.document.replaceChildren();
    this.setStatus_(packageName, message, true);
  }

  /**
   * Envuelve las tablas de primer nivel en un contenedor con desplazamiento horizontal,
   * para que una tabla más ancha que el panel no rompa las palabras ni lo desborde.
   * @private
   */
  wrapTables_() {
    const tables = [...this.parts_.document.querySelectorAll('table')]
      .filter((table) => table.parentElement.closest('table') === null);
    tables.forEach((table) => {
      const wrapper = this.create_('div', undefined, 'm-bidirectionallink-table-scroll');
      table.replaceWith(wrapper);
      wrapper.appendChild(table);
    });
  }

  /**
   * Marca las celdas sin contenido (solo espacios), que el documento usa como sangría
   * de las tablas anidadas; CSS no puede distinguirlas porque contienen texto en blanco.
   * @private
   */
  markEmptyCells_() {
    this.parts_.document.querySelectorAll('td, th').forEach((cell) => {
      if (cell.textContent.trim() === '' && cell.querySelector('img, table') === null) {
        cell.classList.add(EMPTY_CELL_CLASS);
      }
    });
  }

  /**
   * Muestra el documento sanitizado y marca sus artículos.
   * @param {String} packageName Nombre del paquete.
   * @param {DocumentFragment} fragment Documento sanitizado.
   * @param {Array<Number>} linkedArticleIds Artículos con geometrías vinculadas.
   */
  showDocument(packageName, fragment, linkedArticleIds) {
    this.articles_.clear();
    this.clearResult();
    this.setStatus_(packageName, '');
    this.parts_.document.replaceChildren(fragment);
    this.wrapTables_();
    this.markEmptyCells_();
    this.parts_.document.scrollTop = 0;
    const linked = new Set(linkedArticleIds);
    this.parts_.document.querySelectorAll(`h1[${ID_ATTRIBUTE}],h2[${ID_ATTRIBUTE}],h3[${ID_ATTRIBUTE}],h4[${ID_ATTRIBUTE}],h5[${ID_ATTRIBUTE}],h6[${ID_ATTRIBUTE}]`)
      .forEach((heading) => {
        const articleId = articleIdOf(heading.getAttribute(ID_ATTRIBUTE));
        if (articleId !== null && !this.articles_.has(articleId)) {
          const parent = heading.parentElement;
          const block = parent && parent !== this.parts_.document ? parent : heading;
          block.classList.add(ARTICLE_CLASS);
          block.setAttribute(ARTICLE_ATTRIBUTE, String(articleId));
          heading.classList.add(HEADING_CLASS);
          heading.setAttribute(ARTICLE_ATTRIBUTE, String(articleId));
          heading.setAttribute(ACTION_ATTRIBUTE, 'activate');
          heading.setAttribute('tabindex', '0');
          heading.setAttribute('role', 'button');
          if (linked.has(articleId)) {
            block.classList.add(LINKED_CLASS);
            heading.setAttribute('title', this.translate_('result.linked'));
            heading.insertAdjacentElement('afterend', this.createButton_('activate', this.translate_('result.show_on_map'), 'm-bidirectionallink-action', articleId));
          }
          this.articles_.set(articleId, { block, heading });
        }
      });
  }

  /**
   * Avisos de paquete incompleto o de datos descartados.
   * @param {Array<String>} messages Mensajes; vacío oculta los avisos.
   */
  setNotices(messages) {
    const { notices } = this.parts_;
    notices.replaceChildren();
    if (messages.length > 0) {
      const list = this.create_('ul');
      messages.forEach((message) => list.appendChild(this.create_('li', message)));
      notices.append(this.create_('strong', this.translate_('warnings.title')), list);
    }
    notices.hidden = messages.length === 0;
  }

  /**
   * Artículos del documento que existen.
   * @returns {Array<Number>} Identificadores.
   */
  getArticleIds() {
    return [...this.articles_.keys()];
  }

  /**
   * Título de un artículo.
   * @param {Number} articleId Artículo.
   * @returns {String} Texto del encabezado o un título genérico.
   */
  getArticleTitle(articleId) {
    const article = this.articles_.get(articleId);
    const text = article ? article.heading.textContent.trim() : '';
    return text || this.translate_('result.article_fallback', { id: articleId });
  }

  /**
   * Marca como activos solo los artículos indicados.
   * @private
   * @param {Array<Number>} articleIds Artículos.
   */
  markActive_(articleIds) {
    const active = new Set(articleIds);
    this.articles_.forEach(({ block }, articleId) => {
      block.classList.toggle(ACTIVE_CLASS, active.has(articleId));
    });
  }

  /**
   * Rellena la barra de resultados.
   * @private
   * @param {String} title Título.
   * @param {Array<Node>} content Contenido.
   * @param {Boolean} canCenter Muestra la acción de centrar.
   */
  setResult_(title, content, canCenter) {
    const { result } = this.parts_;
    const actions = this.create_('div', undefined, 'm-bidirectionallink-result-actions');
    if (canCenter) {
      actions.appendChild(this.createButton_('center', this.translate_('result.center'), 'm-bidirectionallink-action'));
    }
    actions.appendChild(this.createButton_('clear', this.translate_('result.clear'), 'm-bidirectionallink-action secondary'));
    result.replaceChildren(this.create_('div', title, 'm-bidirectionallink-result-title'), ...content, actions);
    result.hidden = false;
  }

  /**
   * Resultado de seleccionar entidades en el mapa.
   * @param {Object} result Resultado.
   * @param {Array<Number>} result.articleIds Artículos vinculados.
   * @param {Number} result.linkableCount Entidades con identidad de vinculación.
   */
  showFeatureResult({ articleIds, linkableCount }) {
    const present = articleIds.filter((articleId) => this.articles_.has(articleId));
    const ordered = this.getArticleIds().filter((articleId) => present.includes(articleId));
    const missing = articleIds.filter((articleId) => !this.articles_.has(articleId));
    this.markActive_(ordered);
    let title;
    let content = [];
    if (linkableCount === 0) {
      title = this.translate_('result.feature_not_linkable');
    } else if (articleIds.length === 0) {
      title = this.translate_('result.feature_no_articles');
    } else {
      title = this.translate_('result.feature_articles', { count: articleIds.length });
      const list = this.create_('ul');
      ordered.forEach((articleId) => {
        const item = this.create_('li');
        item.appendChild(this.createLink_('goto', this.getArticleTitle(articleId), articleId));
        list.appendChild(item);
      });
      missing.forEach((articleId) => {
        list.appendChild(this.create_('li', this.translate_('result.article_fallback', { id: articleId })));
      });
      content = [list];
    }
    this.setResult_(title, content, articleIds.length > 0);
    if (ordered.length > 0) {
      this.scrollToArticle(ordered[0]);
    }
  }

  /**
   * Resultado de activar un artículo.
   * @param {Object} result Resultado.
   * @param {Number} result.articleId Artículo.
   * @param {Number} result.total Entidades vinculadas.
   * @param {Number} result.highlighted Entidades resaltadas.
   * @param {Number} result.hidden Entidades resaltadas de capas ocultas.
   * @param {Number} result.unresolved Vinculaciones sin entidad en el mapa.
   */
  showArticleResult({
    articleId, total, highlighted, hidden, unresolved,
  }) {
    this.markActive_([articleId]);
    const details = [];
    if (total === 0) {
      details.push(this.translate_('result.article_no_features'));
    } else {
      details.push(this.translate_('result.article_features', { count: highlighted }));
      if (hidden > 0) {
        details.push(this.translate_('result.hidden', { count: hidden }));
      }
      if (unresolved > 0) {
        details.push(this.translate_('result.unresolved', { count: unresolved }));
      }
    }
    const list = this.create_('ul');
    details.forEach((detail) => list.appendChild(this.create_('li', detail)));
    this.setResult_(this.getArticleTitle(articleId), [list], highlighted > 0);
  }

  /**
   * Quita las marcas y la barra de resultados.
   */
  clearResult() {
    this.markActive_([]);
    this.parts_.result.replaceChildren();
    this.parts_.result.hidden = true;
  }

  /**
   * Desplaza el documento hasta un elemento sin cambiar location.hash.
   * @private
   * @param {HTMLElement} element Elemento.
   */
  scrollTo_(element) {
    const container = this.parts_.document;
    if (container.scrollHeight > container.clientHeight) {
      const offset = element.getBoundingClientRect().top - container.getBoundingClientRect().top;
      container.scrollTop += offset;
    } else {
      element.scrollIntoView({ block: 'start' });
    }
  }

  /**
   * Desplaza el documento hasta un artículo.
   * @param {Number} articleId Artículo.
   */
  scrollToArticle(articleId) {
    const article = this.articles_.get(articleId);
    if (article) {
      this.scrollTo_(article.block);
    }
  }

  /**
   * Desplaza el documento hasta el destino de un enlace interno.
   * @private
   * @param {String} target Valor del id original.
   */
  scrollToAnchor_(target) {
    const element = [...this.parts_.document.querySelectorAll(`[${ID_ATTRIBUTE}]`)]
      .find((candidate) => candidate.getAttribute(ID_ATTRIBUTE) === target);
    if (element) {
      this.scrollTo_(element);
    }
  }

  /**
   * Ejecuta la acción de un elemento.
   * @private
   * @param {HTMLElement} element Elemento con data-bl-action.
   */
  runAction_(element) {
    const action = element.getAttribute(ACTION_ATTRIBUTE);
    const articleId = Number(element.getAttribute(ARTICLE_ATTRIBUTE));
    if (action === 'activate') {
      this.handlers_.onActivateArticle(articleId);
    } else if (action === 'goto') {
      this.scrollToArticle(articleId);
    } else if (action === 'center') {
      this.handlers_.onCenter();
    } else if (action === 'clear') {
      this.handlers_.onClear();
    }
  }

  /**
   * Gestiona los clics del panel: enlaces internos y acciones.
   * @private
   * @param {MouseEvent} event Evento.
   */
  handleClick_(event) {
    const anchor = event.target.closest(`a[${HREF_ATTRIBUTE}]`);
    const actionable = event.target.closest(`[${ACTION_ATTRIBUTE}]`);
    if (anchor && this.root_.contains(anchor)) {
      event.preventDefault();
      this.scrollToAnchor_(anchor.getAttribute(HREF_ATTRIBUTE));
    } else if (actionable && this.root_.contains(actionable)) {
      if (actionable.tagName === 'A') {
        event.preventDefault();
      }
      this.runAction_(actionable);
    }
  }

  /**
   * Activa con Intro o Espacio los encabezados de artículo.
   * @private
   * @param {KeyboardEvent} event Evento.
   */
  handleKeyDown_(event) {
    const heading = event.target.closest(`.${HEADING_CLASS}`);
    if (heading && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      this.runAction_(heading);
    }
  }

  /**
   * Quita los listeners y vacía el panel.
   */
  destroy() {
    this.root_.removeEventListener('click', this.onClick_);
    this.root_.removeEventListener('keydown', this.onKeyDown_);
    if (this.packageSelect_) {
      this.packageSelect_.removeEventListener('change', this.onSelectChange_);
    }
    this.setPackages([], null);
    this.reset_();
    this.setStatus_('', '');
  }
}
