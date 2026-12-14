/**
 * @module IDEE/impl/control/LyrcompareInteraction
 */
import SyncedOverlay, { getImageryLayer } from './syncedoverlay';

const LAYER_TIMEOUT = 10000;

const clamp = (value) => Math.min(Math.max(value, 0), 1);

/**
 * @classdesc
 * Modo cortina de Cesium.
 *
 * @api
 */
export default class LyrcompareInteraction {
  /**
   * @constructor
   * @param {Cesium.Viewer} viewer Visor principal.
   * @param {Function} onNotComparable Recibe la capa que no tiene ImageryLayer.
   */
  constructor(viewer, onNotComparable) {
    this.viewer_ = viewer;
    this.onNotComparable_ = onNotComparable;
    this.layers_ = {
      A: null, B: null, C: null, D: null,
    };
    this.comparisonMode = 0;
    this.staticDivision = 1;
    this.opacityVal = 100;
    this.active_ = false;

    /**
     * Posición de la división como fracción del ancho y del alto del lienzo.
     * @private
     * @type {Array<Number>}
     */
    this.fraction_ = [0.5, 0.5];

    /**
     * Vistas superpuestas, que se reutilizan hasta destroy.
     * @private
     * @type {Object}
     */
    this.overlays_ = { top: null, bottom: null };

    /**
     * ImageryLayer del visor con división nativa.
     * @private
     * @type {Set<Cesium.ImageryLayer>}
     */
    this.splitLayers_ = new Set();

    /**
     * splitPosition del visor antes de la cortina.
     * @private
     * @type {Number|null}
     */
    this.previousSplitPosition_ = null;

    this.swipeControl_ = null;
    this.cameraInputs_ = null;
    this.timer_ = null;
    this.size_ = '';
    this.removePostRender_ = null;

    this.onPointerMove_ = (evt) => this.handlePointerMove_(evt);
    this.onSwipeDown_ = (evt) => this.handleSwipeDown_(evt);
    this.onDocumentMove_ = (evt) => this.setPositionFromEvent_(evt);
    this.onDocumentUp_ = () => this.stopDrag_();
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
   * Establece las capas y activa la cortina.
   *
   * @public
   * @function
   * @param {IDEE.Layer} lyrA Capa A.
   * @param {IDEE.Layer} lyrB Capa B.
   * @param {IDEE.Layer} lyrC Capa C.
   * @param {IDEE.Layer} lyrD Capa D.
   * @api
   */
  setLayers(lyrA, lyrB, lyrC, lyrD) {
    this.layers_ = {
      A: lyrA || null, B: lyrB || null, C: lyrC || null, D: lyrD || null,
    };
    if (!this.active_) {
      this.active_ = true;
      this.getWidgetElement_().addEventListener('pointermove', this.onPointerMove_);
      this.removePostRender_ = this.viewer_.scene.postRender
        .addEventListener(() => this.onPostRender_());
    }
    this.ensureSwipeControl_();
    this.apply_();
    this.startCheck_();
  }

  /**
   * Establece la opacidad de las capas comparadas.
   *
   * @public
   * @function
   * @param {Number} opacityVal Opacidad.
   * @api
   */
  setOpacity(opacityVal) {
    this.opacityVal = opacityVal;
    if (this.active_) {
      Object.values(this.layers_)
        .filter((layer) => layer !== null)
        .forEach((layer) => layer.setOpacity(opacityVal / 100));
      this.invalidateOverlays_();
    }
  }

  /**
   * Establece el tipo de división y la devuelve al centro.
   *
   * @public
   * @function
   * @param {Number} staticDivision 0 dinámica, 1 estática, 2 arrastrable.
   * @api
   */
  setStaticDivision(staticDivision) {
    this.staticDivision = staticDivision;
    this.fraction_ = [0.5, 0.5];
    this.stopDrag_();
    this.apply_();
  }

  /**
   * Establece el modo de comparación y devuelve la división al centro.
   *
   * @public
   * @function
   * @param {Number} comparisonMode 0 ninguno, 1 vertical, 2 horizontal, 3 cuatro capas.
   * @api
   */
  setComparisonMode(comparisonMode) {
    this.comparisonMode = comparisonMode;
    this.fraction_ = [0.5, 0.5];
    this.apply_();
  }

  /**
   * Oculta C y D en los modos 1 y 2 y las muestra en los demás, como en OpenLayers.
   *
   * @public
   * @function
   * @api
   */
  setVisibilityLayersCD() {
    const { C, D } = this.layers_;
    if (C !== null && D !== null) {
      const visible = this.comparisonMode !== 1 && this.comparisonMode !== 2;
      C.setVisible(visible);
      D.setVisible(visible);
    }
  }

  /**
   * Aplica el modo actual: división nativa o vistas superpuestas, recortes y control.
   *
   * @private
   * @function
   */
  apply_() {
    const mode = this.active_ ? this.comparisonMode : 0;
    const {
      A, B, C, D,
    } = this.layers_;
    const { LEFT, RIGHT, NONE } = Cesium.SplitDirection;
    if (mode === 1) {
      this.applyNativeSplit_();
    } else {
      this.clearNativeSplit_();
    }
    if (mode === 2) {
      this.setOverlay_('top', [{ layer: A, split: NONE }]);
      this.setOverlay_('bottom', [{ layer: B, split: NONE }]);
    } else if (mode === 3) {
      this.setOverlay_('top', [{ layer: A, split: LEFT }, { layer: B, split: RIGHT }]);
      this.setOverlay_('bottom', [{ layer: C, split: LEFT }, { layer: D, split: RIGHT }]);
    } else {
      this.setOverlay_('top', []);
      this.setOverlay_('bottom', []);
    }
    this.applyDivision_();
    this.updateSwipeControl_();
  }

  /**
   * Asigna capas a una vista superpuesta. Sin capas, la vista se oculta.
   *
   * @private
   * @function
   * @param {String} key 'top' o 'bottom'.
   * @param {Array<Object>} items Capas: { layer, split }.
   */
  setOverlay_(key, items) {
    const valid = items.filter((item) => item.layer !== null);
    if (valid.length > 0 && this.overlays_[key] === null) {
      this.overlays_[key] = new SyncedOverlay(this.viewer_);
    }
    const overlay = this.overlays_[key];
    if (overlay !== null) {
      overlay.setLayers(valid);
      overlay.setVisible(valid.length > 0);
    }
  }

  /**
   * Aplica la posición de la división.
   *
   * @private
   * @function
   */
  applyDivision_() {
    const [fx, fy] = this.fraction_;
    const { top, bottom } = this.overlays_;
    const scene = this.viewer_.scene;
    if (this.active_ && this.comparisonMode === 1 && scene.splitPosition !== fx) {
      scene.splitPosition = fx;
      scene.requestRender();
    }
    if (top !== null) {
      top.setClip(`inset(0 0 ${(1 - fy) * 100}% 0)`);
      top.setSplitPosition(fx);
    }
    if (bottom !== null) {
      bottom.setClip(`inset(${fy * 100}% 0 0 0)`);
      bottom.setSplitPosition(fx);
    }
  }

  /**
   * Divide A (izquierda) y B (derecha) en el visor principal.
   *
   * @private
   * @function
   */
  applyNativeSplit_() {
    const scene = this.viewer_.scene;
    const { LEFT, RIGHT } = Cesium.SplitDirection;
    let changed = false;
    if (this.previousSplitPosition_ === null) {
      this.previousSplitPosition_ = scene.splitPosition;
    }
    [[this.layers_.A, LEFT], [this.layers_.B, RIGHT]].forEach(([layer, direction]) => {
      const imageryLayer = getImageryLayer(layer, this.viewer_);
      if (imageryLayer !== null) {
        this.splitLayers_.add(imageryLayer);
        if (imageryLayer.splitDirection !== direction) {
          imageryLayer.splitDirection = direction;
          changed = true;
        }
      }
    });
    if (changed) {
      scene.requestRender();
    }
  }

  /**
   * Retira la división nativa y restaura splitPosition.
   *
   * @private
   * @function
   */
  clearNativeSplit_() {
    const scene = this.viewer_.scene;
    this.splitLayers_.forEach((item) => {
      const imageryLayer = item;
      if (!imageryLayer.isDestroyed()) {
        imageryLayer.splitDirection = Cesium.SplitDirection.NONE;
      }
    });
    this.splitLayers_.clear();
    if (this.previousSplitPosition_ !== null) {
      scene.splitPosition = this.previousSplitPosition_;
      this.previousSplitPosition_ = null;
    }
    scene.requestRender();
  }

  /**
   * Revisión en cada fotograma del visor.
   *
   * @private
   * @function
   */
  onPostRender_() {
    const { canvas } = this.viewer_.scene;
    const size = `${canvas.clientWidth}x${canvas.clientHeight}`;
    if (this.comparisonMode === 1) {
      this.applyNativeSplit_();
    }
    if (size !== this.size_) {
      this.size_ = size;
      this.moveSwipeControl_();
    }
  }

  /**
   * Pide revisar las vistas superpuestas.
   *
   * @private
   * @function
   */
  invalidateOverlays_() {
    Object.values(this.overlays_)
      .filter((overlay) => overlay !== null)
      .forEach((overlay) => overlay.invalidate());
    this.viewer_.scene.requestRender();
  }

  /**
   * Con la división dinámica, la mueve con el puntero si no hay botones pulsados.
   *
   * @private
   * @function
   * @param {PointerEvent} evt Evento.
   */
  handlePointerMove_(evt) {
    if (this.staticDivision === 0 && evt.buttons === 0 && this.comparisonMode !== 0) {
      this.setPositionFromEvent_(evt);
    }
  }

  /**
   * Con la división arrastrable, empieza a arrastrar el control.
   *
   * @private
   * @function
   * @param {PointerEvent} evt Evento.
   */
  handleSwipeDown_(evt) {
    if (this.staticDivision === 2 && this.cameraInputs_ === null) {
      evt.preventDefault();
      evt.stopPropagation();
      const controller = this.viewer_.scene.screenSpaceCameraController;
      this.cameraInputs_ = controller.enableInputs;
      controller.enableInputs = false;
      document.addEventListener('pointermove', this.onDocumentMove_);
      document.addEventListener('pointerup', this.onDocumentUp_);
      document.addEventListener('pointercancel', this.onDocumentUp_);
    }
  }

  /**
   * Termina el arrastre del control y devuelve la interacción a la cámara.
   *
   * @private
   * @function
   */
  stopDrag_() {
    document.removeEventListener('pointermove', this.onDocumentMove_);
    document.removeEventListener('pointerup', this.onDocumentUp_);
    document.removeEventListener('pointercancel', this.onDocumentUp_);
    if (this.cameraInputs_ !== null) {
      this.viewer_.scene.screenSpaceCameraController.enableInputs = this.cameraInputs_;
      this.cameraInputs_ = null;
    }
  }

  /**
   * Coloca la división en la posición del puntero, dentro del lienzo.
   *
   * @private
   * @function
   * @param {PointerEvent} evt Evento.
   */
  setPositionFromEvent_(evt) {
    const rect = this.viewer_.scene.canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.fraction_ = [
        clamp((evt.clientX - rect.left) / rect.width),
        clamp((evt.clientY - rect.top) / rect.height),
      ];
      this.applyDivision_();
      this.moveSwipeControl_();
    }
  }

  /**
   * Crea el control de la cortina, o reutiliza el que exista, dentro del visor y por
   * encima de las vistas superpuestas.
   *
   * @private
   * @function
   */
  ensureSwipeControl_() {
    let control = document.querySelector('.lyrcompare-swipe-control');
    if (control === null) {
      control = document.createElement('div');
      control.classList.add('lyrcompare-swipe-control');
      const icon = document.createElement('div');
      icon.classList.add('control-icon');
      control.append(icon);
    }
    const widget = this.getWidgetElement_();
    if (control.parentElement !== widget || control !== widget.lastElementChild) {
      widget.appendChild(control);
    }
    if (control !== this.swipeControl_) {
      if (this.swipeControl_ !== null) {
        this.swipeControl_.removeEventListener('pointerdown', this.onSwipeDown_);
      }
      control.addEventListener('pointerdown', this.onSwipeDown_);
      this.swipeControl_ = control;
    }
  }

  /**
   * Actualiza las clases del control según el modo y la división.
   *
   * @private
   * @function
   */
  updateSwipeControl_() {
    const control = this.swipeControl_;
    if (control !== null) {
      const modeClasses = {
        1: ' vertical',
        2: ' horizontal',
        3: ' vertical horizontal',
      };
      const mode = this.active_ ? this.comparisonMode : 0;
      const division = this.staticDivision === 1 ? ' static' : ' dynamic';
      control.className = modeClasses[mode]
        ? `lyrcompare-swipe-control${modeClasses[mode]}${division}`
        : 'lyrcompare-swipe-control';
      control.style.pointerEvents = this.staticDivision === 2 ? 'auto' : 'none';
      this.moveSwipeControl_();
    }
  }

  /**
   * Coloca el control en la posición de la división.
   *
   * @private
   * @function
   */
  moveSwipeControl_() {
    const control = this.swipeControl_;
    if (control !== null) {
      const { canvas } = this.viewer_.scene;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const x = this.comparisonMode === 2 ? width / 2 : this.fraction_[0] * width;
      const y = this.comparisonMode === 1 ? height / 2 : this.fraction_[1] * height;
      control.style.left = `${x - (control.offsetWidth / 2)}px`;
      control.style.top = `${y - (control.offsetHeight / 2)}px`;
    }
  }

  /**
   * Programa la comprobación de que las capas del modo tienen ImageryLayer.
   *
   * @private
   * @function
   */
  startCheck_() {
    clearTimeout(this.timer_);
    this.timer_ = setTimeout(() => this.checkLayers_(), LAYER_TIMEOUT);
  }

  /**
   * Avisa de la primera capa del modo actual que no tiene ImageryLayer.
   *
   * @private
   * @function
   */
  checkLayers_() {
    this.timer_ = null;
    const {
      A, B, C, D,
    } = this.layers_;
    const layers = this.comparisonMode === 3 ? [A, B, C, D] : [A, B];
    const pending = this.active_ && this.comparisonMode !== 0
      ? layers.filter((layer) => layer !== null
        && getImageryLayer(layer, this.viewer_) === null)
      : [];
    if (pending.length > 0) {
      this.onNotComparable_(pending[0]);
    }
  }

  /**
   * Retira la cortina.
   *
   * @public
   * @function
   * @api
   */
  clear() {
    clearTimeout(this.timer_);
    this.timer_ = null;
    this.stopDrag_();
    if (this.active_) {
      this.active_ = false;
      this.getWidgetElement_().removeEventListener('pointermove', this.onPointerMove_);
      this.removePostRender_();
      this.removePostRender_ = null;
    }
    this.apply_();
  }

  /**
   * Retira la cortina y destruye las vistas superpuestas.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.clear();
    Object.keys(this.overlays_).forEach((key) => {
      if (this.overlays_[key] !== null) {
        this.overlays_[key].destroy();
        this.overlays_[key] = null;
      }
    });
    if (this.swipeControl_ !== null) {
      this.swipeControl_.removeEventListener('pointerdown', this.onSwipeDown_);
      this.swipeControl_ = null;
    }
  }
}
