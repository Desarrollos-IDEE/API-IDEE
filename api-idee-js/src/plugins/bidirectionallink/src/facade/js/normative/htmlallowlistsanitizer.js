/**
 * Sanitización del HTML de la normativa por lista blanca. El HTML se analiza con
 * DOMParser, que crea un documento inerte (no ejecuta scripts ni carga recursos), y se
 * reconstruye en el documento de destino copiando solo las etiquetas, atributos, estilos
 * y enlaces permitidos.
 */

/**
 * Prefijo de los atributos que sustituyen a id, class y href internos. Evita que el
 * documento reutilice ids de la página (DOM clobbering) o active estilos de la API.
 * @const
 * @type {String}
 */
const PREFIX = 'data-bl-';

/** Atributo con el id original del elemento. */
export const ID_ATTRIBUTE = `${PREFIX}id`;

/** Atributo con las clases originales del elemento. */
export const CLASS_ATTRIBUTE = `${PREFIX}class`;

/** Atributo con el destino de un enlace interno (#destino). */
export const HREF_ATTRIBUTE = `${PREFIX}href`;

/**
 * Etiquetas que se eliminan con todo su contenido.
 * @const
 * @type {Set<String>}
 */
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'svg', 'math',
  'form', 'input', 'button', 'textarea', 'select', 'option', 'optgroup', 'datalist', 'meta',
  'link', 'base', 'template', 'noscript', 'noembed', 'noframes', 'audio', 'video', 'source',
  'track', 'canvas', 'dialog', 'portal', 'title', 'head', 'map', 'area', 'picture', 'slot',
]);

/**
 * Etiquetas que se conservan. Las que no están en ninguna lista se desenvuelven: se
 * descarta la etiqueta y se conserva su contenido.
 * @const
 * @type {Set<String>}
 */
const ALLOWED_TAGS = new Set([
  'div', 'p', 'br', 'span', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'dl', 'dt',
  'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'colgroup', 'col', 'b',
  'strong', 'i', 'em', 'u', 's', 'sub', 'sup', 'small', 'blockquote', 'pre', 'code', 'hr',
  'figure', 'figcaption', 'section', 'article', 'header', 'footer', 'abbr', 'cite', 'q', 'mark',
]);

/**
 * Atributos permitidos en cualquier etiqueta, con el formato admitido.
 * @const
 * @type {Object<String, RegExp>}
 */
const GLOBAL_ATTRIBUTES = {
  title: /^[^<>]{0,500}$/,
  lang: /^[A-Za-z-]{1,20}$/,
  dir: /^(ltr|rtl|auto)$/i,
};

/**
 * Atributos permitidos por etiqueta, con el formato admitido.
 * @const
 * @type {Object<String, Object<String, RegExp>>}
 */
const TAG_ATTRIBUTES = {
  td: {
    colspan: /^\d{1,3}$/, rowspan: /^\d{1,3}$/, align: /^[a-z]{1,10}$/i, valign: /^[a-z]{1,10}$/i,
  },
  th: {
    colspan: /^\d{1,3}$/, rowspan: /^\d{1,3}$/, align: /^[a-z]{1,10}$/i, valign: /^[a-z]{1,10}$/i,
  },
  tr: { align: /^[a-z]{1,10}$/i, valign: /^[a-z]{1,10}$/i },
  col: { span: /^\d{1,3}$/ },
  colgroup: { span: /^\d{1,3}$/ },
  ol: { start: /^\d{1,6}$/, type: /^[1aAiI]$/ },
  p: { align: /^[a-z]{1,10}$/i },
  div: { align: /^[a-z]{1,10}$/i },
  h1: { align: /^[a-z]{1,10}$/i },
  h2: { align: /^[a-z]{1,10}$/i },
  h3: { align: /^[a-z]{1,10}$/i },
  h4: { align: /^[a-z]{1,10}$/i },
  h5: { align: /^[a-z]{1,10}$/i },
  h6: { align: /^[a-z]{1,10}$/i },
};

/**
 * Propiedades de estilo en línea permitidas: tipografía, alineación, márgenes y
 * rellenos. Nunca posición, tamaño ni valores con funciones como url().
 * @const
 * @type {Array<String>}
 */
const STYLE_PROPERTIES = [
  'font-weight', 'font-style', 'text-align', 'text-decoration', 'vertical-align',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
];

/** Valores de estilo admitidos: sin paréntesis, comillas ni barras. */
const SAFE_STYLE_VALUE = /^[A-Za-z0-9 #%.,-]{1,60}$/;

/** Identificadores y clases admitidos. */
const SAFE_TOKEN = /^[A-Za-z0-9_.:-]{1,128}$/;

/** Protocolos de los enlaces externos. */
const EXTERNAL_PROTOCOLS = ['http:', 'https:', 'mailto:'];

/**
 * Elimina los caracteres de control y espacios con los que se ocultan protocolos
 * peligrosos (p. ej. "java\tscript:").
 * @param {String} value Valor.
 * @returns {String} Valor sin caracteres de control ni espacios.
 */
const stripControlCharacters = (value) => [...String(value)]
  .filter((character) => {
    const code = character.charCodeAt(0);
    return code > 0x20 && (code < 0x7F || code > 0x9F);
  })
  .join('');

/**
 * Clasifica el destino de un enlace.
 * @param {String} raw Valor del atributo href.
 * @returns {{internal: String}|{external: String}|null} Destino interno (sin #), URL
 * externa absoluta http(s) o mailto, o null si se descarta.
 */
export const sanitizeHref = (raw) => {
  const value = stripControlCharacters(raw ?? '');
  let result = null;
  if (value.startsWith('#')) {
    const target = value.slice(1);
    result = SAFE_TOKEN.test(target) ? { internal: target } : null;
  } else if (/^(https?|mailto):/i.test(value)) {
    try {
      const url = new URL(value);
      result = EXTERNAL_PROTOCOLS.includes(url.protocol) ? { external: url.href } : null;
    } catch (error) {
      result = null;
    }
  }
  return result;
};

/**
 * Copia las propiedades de estilo permitidas.
 * @param {Element} source Elemento original.
 * @param {HTMLElement} target Elemento reconstruido.
 */
const copyStyle = (source, target) => {
  STYLE_PROPERTIES.forEach((property) => {
    const value = source.style ? source.style.getPropertyValue(property).trim() : '';
    const negativeMargin = property.startsWith('margin') && value.includes('-');
    if (value !== '' && SAFE_STYLE_VALUE.test(value) && !negativeMargin) {
      target.style.setProperty(property, value);
    }
  });
};

/**
 * Reconstruye un árbol DOM inerte en el documento de destino con lo permitido.
 */
class HtmlRebuilder {
  /**
   * @param {Document} targetDocument Documento en el que se crean los nodos.
   * @param {function(String): String|null} resolveImage URL de una imagen por nombre.
   */
  constructor(targetDocument, resolveImage) {
    this.document_ = targetDocument;
    this.resolveImage_ = resolveImage;
    this.consumed_ = new WeakSet();
    this.removedElements = 0;
    this.removedAttributes = 0;
  }

  /**
   * Añade los nodos hijos permitidos.
   * @param {Node} source Nodo original.
   * @param {Node} target Destino.
   */
  appendChildren(source, target) {
    [...source.childNodes].forEach((node) => {
      if (!this.consumed_.has(node)) {
        this.appendNode(node, target);
      }
    });
  }

  /**
   * Añade un nodo de texto o un elemento; el resto de nodos (comentarios,
   * instrucciones) se descartan.
   * @param {Node} node Nodo original.
   * @param {Node} target Destino.
   */
  appendNode(node, target) {
    if (node.nodeType === 3) {
      target.appendChild(this.document_.createTextNode(node.nodeValue));
    } else if (node.nodeType === 1) {
      this.appendElement(node, target);
    }
  }

  /**
   * Añade un elemento según las listas.
   * @param {Element} element Elemento original.
   * @param {Node} target Destino.
   */
  appendElement(element, target) {
    const tag = String(element.localName).toLowerCase();
    if (DROP_WITH_CONTENT.has(tag)) {
      this.removedElements += 1;
    } else if (tag === 'img') {
      this.appendImage(element, target);
    } else if (ALLOWED_TAGS.has(tag)) {
      const copy = this.document_.createElement(tag);
      this.copyAttributes(element, copy, tag);
      this.appendChildren(element, copy);
      target.appendChild(copy);
    } else {
      this.appendChildren(element, target);
    }
  }

  /**
   * Sustituye una imagen por la del paquete. El nombre es el texto que la sigue
   * (<img>nombre.jpg</img>); el src del HTML nunca se copia.
   * @param {Element} image Imagen original.
   * @param {Node} target Destino.
   */
  appendImage(image, target) {
    const next = image.nextSibling;
    const name = next && next.nodeType === 3 ? next.nodeValue.trim() : '';
    const url = name !== '' ? this.resolveImage_(name) : null;
    if (url) {
      const copy = this.document_.createElement('img');
      copy.setAttribute('src', url);
      copy.setAttribute('alt', name);
      target.appendChild(copy);
      this.consumed_.add(next);
    } else {
      this.removedElements += 1;
    }
  }

  /**
   * Copia los atributos permitidos de un elemento.
   * @param {Element} source Elemento original.
   * @param {HTMLElement} target Elemento reconstruido.
   * @param {String} tag Etiqueta en minúsculas.
   */
  copyAttributes(source, target, tag) {
    [...source.attributes].forEach(({ name, value }) => {
      const attribute = name.toLowerCase();
      const allowed = { ...GLOBAL_ATTRIBUTES, ...(TAG_ATTRIBUTES[tag] || {}) }[attribute];
      if (attribute === 'id' || (attribute === 'name' && tag === 'a')) {
        if (SAFE_TOKEN.test(value) && !target.hasAttribute(ID_ATTRIBUTE)) {
          target.setAttribute(ID_ATTRIBUTE, value);
        }
      } else if (attribute === 'class') {
        const classes = value.split(/\s+/).filter((token) => SAFE_TOKEN.test(token));
        if (classes.length > 0) {
          target.setAttribute(CLASS_ATTRIBUTE, classes.join(' '));
        }
      } else if (attribute === 'href' && tag === 'a') {
        this.copyHref(value, target);
      } else if (attribute === 'style') {
        copyStyle(source, target);
      } else if (allowed && allowed.test(value)) {
        target.setAttribute(attribute, value);
      } else {
        this.removedAttributes += 1;
      }
    });
  }

  /**
   * Copia el destino de un enlace: los internos se resuelven dentro del panel y los
   * externos se abren en otra pestaña sin acceso a esta.
   * @param {String} value Valor del atributo href.
   * @param {HTMLElement} target Enlace reconstruido.
   */
  copyHref(value, target) {
    const href = sanitizeHref(value);
    if (href && href.internal) {
      target.setAttribute('href', '#');
      target.setAttribute(HREF_ATTRIBUTE, href.internal);
    } else if (href && href.external) {
      target.setAttribute('href', href.external);
      target.setAttribute('target', '_blank');
      target.setAttribute('rel', 'noopener noreferrer');
    } else {
      this.removedAttributes += 1;
    }
  }
}

/**
 * Sanitiza el HTML de la normativa.
 * @param {String} html HTML no confiable.
 * @param {Object} options Opciones.
 * @param {Document} options.document Documento en el que se crean los nodos.
 * @param {function(String): String|null} [options.resolveImage] URL de una imagen del
 * paquete por nombre.
 * @returns {{fragment: DocumentFragment, removedElements: Number,
 * removedAttributes: Number}} Contenido seguro y número de elementos y atributos
 * descartados.
 */
export const sanitizeHtml = (html, { document: targetDocument, resolveImage = () => null }) => {
  const parsed = new DOMParser().parseFromString(String(html ?? ''), 'text/html');
  const rebuilder = new HtmlRebuilder(targetDocument, resolveImage);
  const fragment = targetDocument.createDocumentFragment();
  rebuilder.appendChildren(parsed.body, fragment);
  return {
    fragment,
    removedElements: rebuilder.removedElements,
    removedAttributes: rebuilder.removedAttributes,
  };
};
