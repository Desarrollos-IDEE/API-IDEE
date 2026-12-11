/**
 * @module IDEE/impl/control/Panzoombar
 */
import { Math as CesiumMath, SceneMode } from 'cesium';
import Control from './Control';

/** Pitch mínimo (en valor absoluto, seno) para convertir altura en distancia de zoom. */
const MIN_SIN_PITCH = 0.1;

/**
 * @classdesc
 * Barra deslizante de zoom para Cesium. Un deslizador vertical
 * cuyo valor se corresponde con el nivel de zoom (altura de la cámara).
 *
 * Funcionamiento general:
 *  - La relación es bidireccional entre la cámara y el deslizador:
 *    · Cámara -> deslizador: tras cada frame renderizado (postRender) se lee la altura
 *      de la cámara y se coloca el tirador (updateThumb).
 *    · Deslizador -> cámara: al pulsar/arrastrar sobre la pista se calcula la fracción
 *      del recorrido, se convierte en una altura y se mueve la cámara (zoomToHeight).
 *  - La fracción del deslizador (0 = más cerca, 1 = más lejos) se relaciona con la altura
 *    mediante una escala logarítmica, igual que los niveles de zoom (cada nivel duplica
 *    la distancia), de modo que el recorrido de la barra es uniforme.
 *  - Aquí solo se manejan eventos y cámara.
 *    La posición del tirador se delega en CSS mediante la variable --m-panzoombar-fraction.
 *
 * @api
 * @extends {IDEE.impl.Control}
 */
class Panzoombar extends Control {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {Object} [vendorOptions] Opciones de proveedor.
   * @api stable
   */
  constructor(vendorOptions = {}) {
    super();
    /** Indica si el usuario está arrastrando el tirador */
    this.dragging = false;

    // pointerup y pointercancel comparten manejador: ambos terminan el arrastre
    const onPointerUp = this.handlePointerUp.bind(this);
    /**
     * Eventos del carril y sus manejadores. Se guardan (con bind ya aplicado) para poder
     * añadirlos en addTo y eliminarlos exactamente igual en destroy.
     * Se usan Pointer Events para cubrir ratón y táctil con el mismo código.
     */
    this.trackListeners = {
      pointerdown: this.handlePointerDown.bind(this),
      pointermove: this.handlePointerMove.bind(this),
      pointerup: onPointerUp,
      pointercancel: onPointerUp,
    };
  }

  /**
   * Este método añade el control al mapa.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {HTMLElement} element Elemento del control.
   * @api stable
   */
  addTo(map, element) {
    super.addTo(map, element);
    // la barra
    this.track = element.querySelector('.m-panzoombar-track');
    // la bola
    this.thumb = element.querySelector('.m-panzoombar-thumb');
    Object.entries(this.trackListeners)
      .forEach(([type, listener]) => this.track.addEventListener(type, listener));

    // Sincroniza el deslizador con la cámara tras cada renderizado. Así el tirador también
    // refleja los cambios hechos por otros medios (rueda del ratón, flyTo, etc.).
    // addEventListener devuelve una función que cancela la suscripción (se usa en destroy).
    this.unsubscribePostRender = map.getMapImpl()
      .scene.postRender.addEventListener(() => this.updateThumb());
    // Posición inicial del tirador
    this.updateThumb(true);
  }

  /**
   * Rango de alturas de cámara (m) permitido: [mínima, máxima].
   * El mapa traduce sus niveles de zoom mínimo/máximo a metros con zoom_meters y
   * los aplica como maximumZoomDistance/minimumZoomDistance. Sin límites, se usan
   * los extremos de zoom_meters.
   *
   * @private
   * @function
   * @returns {Array<Number>} Alturas mínima y máxima.
   */
  getHeightRange() {
    const sscc = this.facadeMap_.getMapImpl().scene.screenSpaceCameraController;
    // zoom_meters: tabla nivel de zoom -> metros de altura
    const meters = Object.values(this.facadeMap_.zoom_meters).map(Number);
    // Se toma la restricción más estricta entre la del controlador de cámara y la de la tabla
    const min = Math.max(sscc.minimumZoomDistance, Math.min(...meters));
    const max = Math.min(sscc.maximumZoomDistance, Math.max(...meters));
    // Evita un rango vacío (división por cero en la escala logarítmica)
    return [min, Math.max(max, min * 2)];
  }

  /**
   * Fracción [0, 1] del deslizador (0 = más cerca, 1 = más lejos) para una altura.
   * La escala es logarítmica, igual que los niveles de zoom.
   *
   * @private
   * @function
   * @param {Number} height Altura en metros.
   * @returns {Number} Fracción.
   */
  heightToFraction(height) {
    const [min, max] = this.getHeightRange();
    // Normaliza en escala logarítmica: log(h/min) / log(max/min) => 0 en min, 1 en max.
    // Se acota por debajo (Math.max) y por encima (Math.min) por
    // si la cámara queda fuera del rango.
    const fraction = Math.log(Math.max(height, min) / min) / Math.log(max / min);
    return Math.min(fraction, 1);
  }

  /**
   * Altura en metros para una fracción [0, 1] del deslizador.
   *
   * @private
   * @function
   * @param {Number} fraction Fracción.
   * @returns {Number} Altura en metros.
   */
  fractionToHeight(fraction) {
    const [min, max] = this.getHeightRange();
    // Inversa de heightToFraction: h = min * (max/min)^fraction
    return min * ((max / min) ** fraction);
  }

  /**
   * Altura actual de la cámara en metros sobre el terreno.
   * Se mide respecto al terreno (y no al elipsoide) porque es la distancia
   * que Cesium limita con minimumZoomDistance / maximumZoomDistance.
   *
   * @private
   * @function
   * @returns {Number} Altura.
   */
  getCameraHeight() {
    const { camera, scene } = this.facadeMap_.getMapImpl();
    // positionCartographic.height es la altura sobre el elipsoide
    const position = camera.positionCartographic;
    // Se resta la altitud del terreno bajo la cámara (0 si no hay globo o aún no hay dato)
    return position.height - (scene.globe?.getHeight(position) ?? 0);
  }

  /**
   * Coloca el deslizador según la altura actual de la cámara.
   *
   * @private
   * @function
   * @param {Boolean} [force=false] Fuerza la actualización.
   */
  updateThumb(force = false) {
    // Durante el arrastre manda el puntero: si se sincronizara con la cámara, el tirador
    // "saltaría" porque la cámara va un frame por detrás de la posición del puntero.
    if (this.dragging && !force) {
      return;
    }
    const height = this.getCameraHeight();
    // Esto se ejecuta en cada frame; si la altura no cambió se evita tocar el DOM
    if (!force && height === this.lastHeight) {
      return;
    }
    this.lastHeight = height;
    const fraction = this.heightToFraction(height);
    this.setThumbFraction(fraction);
  }

  /**
   * Coloca el tirador según una fracción [0, 1] del recorrido.
   *
   * @private
   * @function
   * @param {Number} fraction Fracción.
   */
  setThumbFraction(fraction) {
    this.thumb.style.setProperty('--m-panzoombar-fraction', fraction);
  }

  /**
   * Lleva la cámara a una altura dada desplazándola a lo largo de su dirección de vista,
   * de forma que se conserva el rumbo y la inclinación.
   *
   * @public
   * @function
   * @param {Number} targetHeight Altura objetivo en metros.
   * @api
   */
  zoomToHeight(targetHeight) {
    const { camera, scene } = this.facadeMap_.getMapImpl();
    // Durante la transición entre modos (2D/3D/Columbus) la cámara no es manipulable
    if (scene.mode === SceneMode.MORPHING) {
      return;
    }
    const [min, max] = this.getHeightRange();
    // Metros de altura que hay que ganar (>0 acercar) o perder (<0 alejar)
    const delta = this.getCameraHeight() - CesiumMath.clamp(targetHeight, min, max);
    // camera.zoomIn mueve la cámara a lo largo de su dirección de vista, no en vertical.
    // Con la cámara inclinada, avanzar d metros solo cambia la altura en d * sin(pitch),
    // así que se divide para que la altura final sea la deseada.
    // MIN_SIN_PITCH evita dividir por ~0 con la cámara casi horizontal.
    const sinPitch = scene.mode === SceneMode.SCENE2D
      ? 1 : Math.max(Math.abs(Math.sin(camera.pitch)), MIN_SIN_PITCH);
    // Una distancia negativa aleja la cámara
    camera.zoomIn(delta / sinPitch);
  }

  /**
   * Convierte la posición vertical del puntero en fracción del deslizador y hace zoom.
   *
   * @private
   * @function
   * @param {PointerEvent} e Evento.
   */
  zoomFromPointer(e) {
    const rect = this.track.getBoundingClientRect();
    // El centro del tirador recorre la pista descontando medio tirador por cada extremo
    const half = this.thumb.offsetHeight / 2;
    const fraction = CesiumMath.clamp(
      (e.clientY - rect.top - half) / (rect.height - (2 * half)),
      0,
      1,
    );
    this.setThumbFraction(fraction);
    this.zoomToHeight(this.fractionToHeight(fraction));
  }

  /**
   * @private
   * @function
   * @param {PointerEvent} e Evento.
   */
  handlePointerDown(e) {
    // Evita que el evento llegue al canvas de Cesium (que movería la cámara/seleccionaría texto)
    e.preventDefault();
    e.stopPropagation();
    this.dragging = true;
    // Clase para estilos de estado "arrastrando" (p. ej. tirador resaltado)
    this.element.classList.add('m-panzoombar-dragging');
    // Captura el puntero: los pointermove/pointerup siguen llegando a la pista aunque
    // el cursor salga de ella durante el arrastre
    this.track.setPointerCapture(e.pointerId);
    // Un simple clic en la pista también hace zoom a esa posición
    this.zoomFromPointer(e);
  }

  /**
   * @private
   * @function
   * @param {PointerEvent} e Evento.
   */
  handlePointerMove(e) {
    if (this.dragging) {
      e.preventDefault();
      this.zoomFromPointer(e);
    }
  }

  /**
   * @private
   * @function
   * @param {PointerEvent} e Evento.
   */
  handlePointerUp(e) {
    if (!this.dragging) {
      return;
    }
    this.dragging = false;
    this.element.classList.remove('m-panzoombar-dragging');
    if (this.track.hasPointerCapture(e.pointerId)) {
      this.track.releasePointerCapture(e.pointerId);
    }
    // Reajusta el tirador a la altura real de la cámara (p. ej. si Cesium limitó el zoom
    // por terreno u otras restricciones y no coincide con donde se soltó el puntero)
    this.updateThumb(true);
  }

  /**
   * Esta función destruye este control y limpia el HTML y los eventos.
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    // Libera los listeners del DOM y la suscripción a postRender para evitar fugas
    if (this.track) {
      Object.entries(this.trackListeners)
        .forEach(([type, listener]) => this.track.removeEventListener(type, listener));
    }
    if (this.unsubscribePostRender) {
      this.unsubscribePostRender();
      this.unsubscribePostRender = undefined;
    }
    super.destroy();
  }
}

export default Panzoombar;
