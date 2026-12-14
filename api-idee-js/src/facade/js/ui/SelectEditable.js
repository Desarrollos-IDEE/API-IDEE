/**
 * @module IDEE/ui/SelectEditable
 */
import 'assets/css/selectEditable';
import selectEditableTemplate from 'templates/selectEditable';
import { compileSync as compileTemplate } from '../util/Template';
import { getValue } from '../i18n/language';

/**
 * Clase CSS del componente con la lista desplegada.
 * @const
 * @type {String}
 */
const OPEN_CLASS = 'm-select-editable-open';

/**
 * Clase CSS de la opción activa al navegar con el teclado.
 * @const
 * @type {String}
 */
const ACTIVE_CLASS = 'm-select-editable-active';

/**
 * Contador para generar identificadores únicos.
 * @type {Number}
 */
let instances = 0;

/**
 * @classdesc
 * Selector desplegable con opción para añadir un valor nuevo. Muestra un campo de
 * solo lectura con el valor elegido y, al recibir el foco, la lista de valores. La
 * primera opción, «Añadir {item}», convierte el campo en editable para escribir un
 * valor que no está en la lista: Intro lo confirma; Escape o perder el foco lo
 * cancelan y restauran el valor anterior.
 *
 * El componente gestiona su HTML, sus estilos y sus eventos (todos sobre sus propios
 * nodos), con semántica accesible de combobox: flechas para recorrer la lista, Intro
 * para elegir y Escape para cerrarla.
 *
 * @api
 */
class SelectEditable {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {Object} options Opciones del componente.
   * @param {Array<Object|String>} [options.items] Valores de la lista: cadenas u objetos
   * { value, label }.
   * @param {String} [options.value] Valor seleccionado.
   * @param {String} [options.item] Nombre del tipo de valor, usado en los textos
   * «Añadir {item}» y «Escribe tu {item}».
   * @param {String} [options.label] Etiqueta accesible y título del campo.
   * @param {Number} [options.order] Orden de tabulación del campo.
   * @param {String} [options.id] Identificador del componente; se genera si no se indica.
   * @param {function(String)} [options.onSelect] Se llama al elegir un valor de la lista.
   * @param {function(String)} [options.onCreate] Se llama al confirmar un valor escrito.
   * @api
   */
  constructor(options = {}) {
    instances += 1;
    const texts = getValue('selecteditable');
    const item = options.item || '';

    /**
     * Identificador del componente.
     * @private
     * @type {String}
     */
    this.id_ = options.id || `m-select-editable-${instances}`;

    /**
     * Valor seleccionado.
     * @private
     * @type {String}
     */
    this.value_ = options.value === undefined || options.value === null ? '' : String(options.value);

    /**
     * Texto de ayuda del campo al escribir un valor nuevo.
     * @private
     * @type {String}
     */
    this.placeholder_ = texts.placeholder.replace('{item}', item);

    /**
     * Función que se llama al elegir un valor de la lista.
     * @private
     * @type {function(String)}
     */
    this.onSelect_ = options.onSelect || (() => {});

    /**
     * Función que se llama al confirmar un valor escrito.
     * @private
     * @type {function(String)}
     */
    this.onCreate_ = options.onCreate || (() => {});

    /**
     * Indica si el campo está en modo de escritura.
     * @private
     * @type {Boolean}
     */
    this.editing_ = false;

    /**
     * Posición de la opción activa al navegar con el teclado (-1: ninguna).
     * @private
     * @type {Number}
     */
    this.activeIndex_ = -1;

    /**
     * Suscripciones a eventos: [elemento, evento, manejador].
     * @private
     * @type {Array<Array>}
     */
    this.listeners_ = [];

    const items = (options.items || []).map((entry, index) => {
      const value = String(typeof entry === 'object' ? entry.value : entry);
      const label = typeof entry === 'object' && entry.label !== undefined ? entry.label : value;
      return {
        id: `${this.id_}-option-${index}`,
        value,
        label,
        selected: value === this.value_,
      };
    });

    /**
     * Elemento raíz del componente.
     * @private
     * @type {HTMLElement}
     */
    this.element_ = compileTemplate(selectEditableTemplate, {
      vars: {
        id: this.id_,
        value: this.value_,
        label: options.label || '',
        order: options.order,
        addLabel: texts.add.replace('{item}', item),
        items,
      },
    });

    /**
     * Campo de texto del componente.
     * @private
     * @type {HTMLInputElement}
     */
    this.input_ = this.element_.querySelector('.m-select-editable-input');

    /**
     * Lista de opciones.
     * @private
     * @type {HTMLElement}
     */
    this.list_ = this.element_.querySelector('.m-select-editable-list');

    /**
     * Opciones de la lista, empezando por «Añadir {item}».
     * @private
     * @type {Array<HTMLElement>}
     */
    this.options_ = Array.from(this.list_.querySelectorAll('[role="option"]'));

    this.addEvents_();
  }

  /**
   * Este método registra los eventos del campo y de la lista.
   * @private
   * @function
   */
  addEvents_() {
    this.listen_(this.input_, 'focus', () => this.openWhenReadonly_());
    this.listen_(this.input_, 'click', () => this.openWhenReadonly_());
    this.listen_(this.input_, 'blur', () => this.onBlur_());
    this.listen_(this.input_, 'keydown', (evt) => this.onKeyDown_(evt));
    this.listen_(this.list_, 'mousedown', (evt) => {
      evt.preventDefault();
      const option = evt.target.closest('[role="option"]');
      if (option !== null && this.list_.contains(option)) {
        this.choose_(option);
      }
    });
  }

  /**
   * Este método añade un manejador de evento y lo guarda para eliminarlo después.
   * @private
   * @function
   * @param {HTMLElement} target Elemento.
   * @param {String} type Tipo de evento.
   * @param {function} handler Manejador.
   */
  listen_(target, type, handler) {
    target.addEventListener(type, handler);
    this.listeners_.push([target, type, handler]);
  }

  /**
   * Este método despliega la lista si el campo no está en modo de escritura.
   * @private
   * @function
   */
  openWhenReadonly_() {
    if (!this.editing_) {
      this.open_();
    }
  }

  /**
   * Este método despliega la lista.
   * @private
   * @function
   */
  open_() {
    this.element_.classList.add(OPEN_CLASS);
    this.input_.setAttribute('aria-expanded', 'true');
  }

  /**
   * Este método pliega la lista y quita la opción activa.
   * @private
   * @function
   */
  close_() {
    this.element_.classList.remove(OPEN_CLASS);
    this.input_.setAttribute('aria-expanded', 'false');
    this.setActive_(-1);
  }

  /**
   * Indica si la lista está desplegada.
   * @private
   * @function
   * @returns {Boolean} Verdadero si está desplegada.
   */
  isOpen_() {
    return this.element_.classList.contains(OPEN_CLASS);
  }

  /**
   * Este método marca como activa una opción de la lista.
   * @private
   * @function
   * @param {Number} index Posición de la opción (-1: ninguna).
   */
  setActive_(index) {
    this.options_.forEach((option) => option.classList.remove(ACTIVE_CLASS));
    this.activeIndex_ = index;
    if (index >= 0 && index < this.options_.length) {
      const option = this.options_[index];
      option.classList.add(ACTIVE_CLASS);
      this.input_.setAttribute('aria-activedescendant', option.id);
      if (typeof option.scrollIntoView === 'function') {
        option.scrollIntoView({ block: 'nearest' });
      }
    } else {
      this.input_.removeAttribute('aria-activedescendant');
    }
  }

  /**
   * Este método mueve la opción activa.
   * @private
   * @function
   * @param {Number} step Desplazamiento (1 hacia abajo, -1 hacia arriba).
   */
  moveActive_(step) {
    const total = this.options_.length;
    let index = this.activeIndex_ + step;
    if (this.activeIndex_ < 0) {
      index = step > 0 ? 0 : total - 1;
    }
    this.open_();
    this.setActive_((index + total) % total);
  }

  /**
   * Este método gestiona el teclado del campo.
   * @private
   * @function
   * @param {KeyboardEvent} evt Evento de teclado.
   */
  onKeyDown_(evt) {
    if (this.editing_) {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        this.confirm_();
      } else if (evt.key === 'Escape') {
        evt.preventDefault();
        evt.stopPropagation();
        this.cancel_();
      }
    } else if (evt.key === 'ArrowDown' || evt.key === 'ArrowUp') {
      evt.preventDefault();
      this.moveActive_(evt.key === 'ArrowDown' ? 1 : -1);
    } else if (evt.key === 'Enter') {
      evt.preventDefault();
      if (this.isOpen_() && this.activeIndex_ >= 0) {
        this.choose_(this.options_[this.activeIndex_]);
      } else {
        this.open_();
      }
    } else if (evt.key === 'Escape' && this.isOpen_()) {
      evt.preventDefault();
      evt.stopPropagation();
      this.close_();
    }
  }

  /**
   * Este método pliega la lista al perder el foco y cancela la escritura en curso.
   * @private
   * @function
   */
  onBlur_() {
    this.close_();
    if (this.editing_) {
      this.cancel_();
    }
  }

  /**
   * Este método elige una opción: «Añadir {item}» pasa a modo de escritura y el
   * resto selecciona su valor.
   * @private
   * @function
   * @param {HTMLElement} option Opción elegida.
   */
  choose_(option) {
    this.close_();
    if (option.dataset.add === 'true') {
      this.startEditing_();
    } else {
      this.setValue(option.dataset.value);
      this.onSelect_(this.value_);
    }
  }

  /**
   * Este método convierte el campo en editable para escribir un valor nuevo.
   * @private
   * @function
   */
  startEditing_() {
    this.editing_ = true;
    this.input_.removeAttribute('readonly');
    this.input_.value = '';
    this.input_.placeholder = this.placeholder_;
    this.input_.focus();
  }

  /**
   * Este método termina el modo de escritura y deja el campo de solo lectura.
   * @private
   * @function
   */
  stopEditing_() {
    this.editing_ = false;
    this.input_.setAttribute('readonly', 'readonly');
    this.input_.removeAttribute('placeholder');
  }

  /**
   * Este método confirma el valor escrito. Si está vacío, cancela la escritura.
   * @private
   * @function
   */
  confirm_() {
    const value = this.input_.value.trim();
    this.stopEditing_();
    if (value === '') {
      this.input_.value = this.value_;
    } else {
      this.input_.value = value;
      this.onCreate_(value);
    }
  }

  /**
   * Este método cancela la escritura y restaura el valor seleccionado.
   * @private
   * @function
   */
  cancel_() {
    this.stopEditing_();
    this.input_.value = this.value_;
  }

  /**
   * Este método añade el componente a un contenedor.
   *
   * @public
   * @function
   * @param {HTMLElement} container Contenedor.
   * @returns {IDEE.ui.SelectEditable} El propio componente.
   * @api
   */
  mount(container) {
    container.appendChild(this.element_);
    return this;
  }

  /**
   * Este método devuelve el elemento raíz del componente.
   *
   * @public
   * @function
   * @returns {HTMLElement} Elemento del componente.
   * @api
   */
  getElement() {
    return this.element_;
  }

  /**
   * Este método devuelve el valor seleccionado.
   *
   * @public
   * @function
   * @returns {String} Valor.
   * @api
   */
  getValue() {
    return this.value_;
  }

  /**
   * Este método cambia el valor seleccionado sin lanzar onSelect.
   *
   * @public
   * @function
   * @param {String} value Valor.
   * @api
   */
  setValue(value) {
    this.value_ = value === undefined || value === null ? '' : String(value);
    if (!this.editing_) {
      this.input_.value = this.value_;
    }
    this.options_.forEach((option) => {
      const selected = option.dataset.add !== 'true' && option.dataset.value === this.value_;
      option.setAttribute('aria-selected', String(selected));
    });
  }

  /**
   * Este método elimina los eventos y el HTML del componente.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.listeners_.forEach(([target, type, handler]) => {
      target.removeEventListener(type, handler);
    });
    this.listeners_ = [];
    this.element_.remove();
  }
}

export default SelectEditable;
