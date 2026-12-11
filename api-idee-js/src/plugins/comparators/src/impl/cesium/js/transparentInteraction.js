/**
 * @module IDEE/impl/control/TransparentInteraction
 */
import SyncedOverlay, { getImageryLayer } from './syncedoverlay';

const LAYER_TIMEOUT = 10000;

/**
 * @classdesc
 * Lupa de Cesium. Crea una vista superpuesta y sincronizada con el visor principal, que reproduce
 * la capa seleccionada y se recorta con clip-path, de modo que la capa se ve solo en una zona
 * de la pantalla.
 *
 * @api
 */
export default class TransparentInteraction {
  /**
   * @constructor
   * @param {Cesium.Viewer} viewer Visor principal.
   * @param {Function} onNotComparable Recibe la capa si no tiene ImageryLayer a tiempo.
   */
  constructor(viewer, onNotComparable) {
    this.viewer_ = viewer;
    this.onNotComparable_ = onNotComparable;
    this.layer_ = null;
    this.radius = 100;
    this.freeze = false;

    /**
     * Centro de la lupa en píxeles del lienzo.
     * @public
     * @type {Array<Number>|null}
     */
    this.pos = null;

    this.overlay_ = null;
    this.ring_ = null;
    this.timer_ = null;
    this.active_ = false;
    this.onPointer_ = (evt) => this.handlePointer_(evt);
  }

  /**
   * Elemento del visor que contiene el lienzo.
   *
   * @private
   * @function
   * @returns {HTMLElement} Elemento .cesium-widget.
   */
  getWidgetElement_() {
    return this.viewer_.scene.canvas.parentElement;
  }

  /**
   * Aplica la lupa a una capa.
   *
   * @public
   * @function
   * @param {IDEE.Layer} layer Capa.
   * @param {Number} radius Radio en píxeles.
   * @param {Boolean} freeze Verdadero si la posición está congelada.
   * @param {Array<Number>|Boolean} freezePosition Posición previa.
   * @api
   */
  setLayer(layer, radius, freeze, freezePosition) {
    this.layer_ = layer;
    this.radius = radius || 100;
    this.freeze = freeze === true;
    if (Array.isArray(freezePosition)) {
      this.pos = freezePosition;
    }
    if (this.overlay_ === null) {
      this.overlay_ = new SyncedOverlay(this.viewer_);
    }
    if (this.ring_ === null) {
      this.ring_ = document.createElement('div');
      this.ring_.className = 'm-comparators-spyring';
    }
    const widget = this.getWidgetElement_();
    if (this.ring_.parentElement !== widget) {
      widget.appendChild(this.ring_);
    }
    if (!this.active_) {
      this.active_ = true;
      widget.addEventListener('pointermove', this.onPointer_);
      widget.addEventListener('pointerdown', this.onPointer_);
    }
    this.overlay_.setLayers([{ layer, split: Cesium.SplitDirection.NONE }]);
    this.overlay_.setVisible(true);
    this.update_();
    clearTimeout(this.timer_);
    this.timer_ = setTimeout(() => this.checkLayer_(), LAYER_TIMEOUT);
  }

  /**
   * Establece el radio.
   *
   * @public
   * @function
   * @param {Number} radius Radio en píxeles.
   * @api
   */
  setRadius(radius) {
    this.radius = radius;
    this.update_();
  }

  /**
   * Congela o descongela la posición.
   *
   * @public
   * @function
   * @param {Boolean} value Verdadero para congelarla.
   * @api
   */
  setFreeze(value) {
    this.freeze = value;
    this.update_();
  }

  /**
   * Alterna la congelación de la posición.
   *
   * @public
   * @function
   * @api
   */
  toogleFreeze() {
    this.setFreeze(!this.freeze);
  }

  /**
   * Mueve la lupa con el puntero si no está congelada.
   *
   * @private
   * @function
   * @param {PointerEvent} evt Evento.
   */
  handlePointer_(evt) {
    const rect = this.viewer_.scene.canvas.getBoundingClientRect();
    if (!this.freeze && rect.width > 0) {
      this.pos = [evt.clientX - rect.left, evt.clientY - rect.top];
      this.update_();
    }
  }

  /**
   * Aplica el recorte de la vista y coloca el anillo de la lupa.
   *
   * @private
   * @function
   */
  update_() {
    if (this.overlay_ !== null && this.ring_ !== null) {
      const visible = this.active_ && this.pos !== null;
      const [x, y] = visible ? this.pos : [0, 0];
      const radius = visible ? this.radius : 0;
      this.overlay_.setClip(`circle(${radius}px at ${x}px ${y}px)`);
      this.ring_.style.display = visible ? 'block' : 'none';
      this.ring_.style.left = `${x - radius}px`;
      this.ring_.style.top = `${y - radius}px`;
      this.ring_.style.width = `${radius * 2}px`;
      this.ring_.style.height = `${radius * 2}px`;
      this.ring_.classList.toggle('frozen', this.freeze === true);
    }
  }

  /**
   * Avisa si la capa no tiene ImageryLayer.
   *
   * @private
   * @function
   */
  checkLayer_() {
    this.timer_ = null;
    if (this.active_ && this.layer_ !== null
      && getImageryLayer(this.layer_, this.viewer_) === null) {
      this.onNotComparable_(this.layer_);
    }
  }

  /**
   * Retira la lupa.
   *
   * @public
   * @function
   * @api
   */
  clear() {
    clearTimeout(this.timer_);
    this.timer_ = null;
    if (this.active_) {
      this.active_ = false;
      const widget = this.getWidgetElement_();
      widget.removeEventListener('pointermove', this.onPointer_);
      widget.removeEventListener('pointerdown', this.onPointer_);
    }
    if (this.overlay_ !== null) {
      this.overlay_.setLayers([]);
      this.overlay_.setVisible(false);
    }
    this.layer_ = null;
    this.update_();
  }

  /**
   * Retira la lupa, destruye la vista y quita el anillo de la lupa.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.clear();
    if (this.overlay_ !== null) {
      this.overlay_.destroy();
      this.overlay_ = null;
    }
    if (this.ring_ !== null) {
      this.ring_.remove();
      this.ring_ = null;
    }
  }
}
