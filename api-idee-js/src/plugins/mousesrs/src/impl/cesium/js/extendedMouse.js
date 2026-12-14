/**
 * @module IDEE/impl/control/Mouse
 */

/**
 * Espera, en milisegundos, desde el último movimiento del ratón hasta consultar la
 * altura del terreno.
 * @const
 * @type {Number}
 */
const ELEVATION_DELAY = 100;

/**
 * @classdesc
 * Indicador de la posición del ratón sobre el globo de Cesium. Obtiene el punto del
 * terreno bajo el puntero, lo expresa en el sistema de referencia elegido y consulta
 * siempre su altura (Z), con independencia de "activeZ".
 *
 * La altura es la del modelo de terreno del visor a su máxima resolución
 * (Cesium.sampleTerrainMostDetailed) y sin la exageración vertical de la escena.
 *
 * @api
 */
class Mouse {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {Object} options Opciones.
   * @param {Cesium.Viewer} options.viewer Visor de Cesium.
   * @param {HTMLElement} options.target Contenedor del indicador.
   * @param {String} options.srs Código EPSG en el que se muestran las coordenadas.
   * @param {function(Array<Number>|null, Number|null): String}
   * options.formatPosition Función de la fachada que construye el HTML de la posición.
   * @api
   */
  constructor(options) {
    /**
     * Visor de Cesium.
     * @private
     * @type {Cesium.Viewer}
     */
    this.viewer_ = options.viewer;

    /**
     * Función de la fachada que construye el HTML de la posición.
     * @private
     * @type {function}
     */
    this.formatPosition_ = options.formatPosition;

    /**
     * Transformación de EPSG:4326 al sistema de referencia elegido; null si proj4 no
     * conoce el sistema de referencia.
     * @private
     * @type {Object|null}
     */
    this.converter_ = null;
    try {
      this.converter_ = proj4('EPSG:4326', options.srs);
    } catch (error) {
      this.converter_ = null;
    }

    /**
     * Coordenada bajo el ratón en el sistema de referencia elegido: undefined antes del
     * primer movimiento y null si el puntero no está sobre el globo.
     * @private
     * @type {Array<Number>|null|undefined}
     */
    this.coordinate_ = undefined;

    /**
     * Altura de la última posición; null mientras se consulta o si no hay datos.
     * @private
     * @type {Number|null}
     */
    this.elevation_ = null;

    /**
     * Identificador de la última consulta de altura.
     * @private
     * @type {Number}
     */
    this.requestId_ = 0;

    /**
     * Temporizador de la consulta de altura pendiente.
     * @private
     * @type {Number|null}
     */
    this.timer_ = null;

    /**
     * Indica si el indicador se ha destruido.
     * @private
     * @type {Boolean}
     */
    this.destroyed_ = false;

    /**
     * Último HTML pintado.
     * @private
     * @type {String|null}
     */
    this.renderedHTML_ = null;

    /**
     * Elemento del indicador.
     * @private
     * @type {HTMLElement}
     */
    this.element_ = document.createElement('div');
    this.element_.className = 'm-mouse-srs';
    options.target.appendChild(this.element_);

    /**
     * Manejador de los eventos del ratón sobre el lienzo de la escena.
     * @private
     * @type {Cesium.ScreenSpaceEventHandler}
     */
    this.handler_ = new Cesium.ScreenSpaceEventHandler(this.viewer_.scene.canvas);
    this.handler_.setInputAction(
      (movement) => this.onMouseMove_(movement),
      Cesium.ScreenSpaceEventType.MOUSE_MOVE,
    );

    this.render_();
  }

  /**
   * Este método devuelve el elemento del indicador.
   *
   * @public
   * @function
   * @returns {HTMLElement} Elemento.
   * @api
   */
  getElement() {
    return this.element_;
  }

  /**
   * Este método actualiza la posición con el movimiento del ratón.
   * @private
   * @function
   * @param {Object} movement Movimiento de Cesium.ScreenSpaceEventHandler.
   */
  onMouseMove_(movement) {
    const cartographic = this.pickCartographic_(movement.endPosition);
    this.coordinate_ = cartographic === undefined ? null : this.toSRS_(cartographic);
    this.requestElevation_(this.coordinate_ === null ? undefined : cartographic);
    this.render_();
  }

  /**
   * Este método obtiene el punto del globo bajo un píxel: sobre el terreno dibujado y,
   * si todavía no hay teselas en ese punto, sobre el elipsoide.
   * @private
   * @function
   * @param {Cesium.Cartesian2} pixel Píxel del lienzo.
   * @returns {Cesium.Cartographic|undefined} Punto o undefined si el puntero no está
   * sobre el globo.
   */
  pickCartographic_(pixel) {
    const { camera, scene } = this.viewer_;
    const ray = camera.getPickRay(pixel);
    let position = Cesium.defined(ray) ? scene.globe.pick(ray, scene) : undefined;
    if (!Cesium.defined(position)) {
      position = camera.pickEllipsoid(pixel, scene.globe.ellipsoid);
    }
    let cartographic;
    if (Cesium.defined(position)) {
      cartographic = Cesium.Cartographic.fromCartesian(position, scene.globe.ellipsoid);
    }
    return cartographic;
  }

  /**
   * Este método expresa un punto en el sistema de referencia elegido.
   * @private
   * @function
   * @param {Cesium.Cartographic} cartographic Punto.
   * @returns {Array<Number>|null} Coordenada o null si no se puede transformar.
   */
  toSRS_(cartographic) {
    const lonLat = [
      Cesium.Math.toDegrees(cartographic.longitude),
      Cesium.Math.toDegrees(cartographic.latitude),
    ];
    let coordinate = null;
    if (this.converter_ !== null) {
      try {
        const transformed = this.converter_.forward(lonLat);
        if (Number.isFinite(transformed[0]) && Number.isFinite(transformed[1])) {
          coordinate = transformed;
        }
      } catch (error) {
        coordinate = null;
      }
    }
    return coordinate;
  }

  /**
   * Este método descarta la altura anterior y programa la consulta al terreno. Sin
   * terreno con disponibilidad de teselas (por ejemplo, el elipsoide) no hay altura.
   * @private
   * @function
   * @param {Cesium.Cartographic|undefined} cartographic Punto o undefined si no hay.
   */
  requestElevation_(cartographic) {
    this.requestId_ += 1;
    const requestId = this.requestId_;
    clearTimeout(this.timer_);
    this.timer_ = null;
    this.elevation_ = null;
    const { terrainProvider } = this.viewer_;
    if (cartographic !== undefined && Cesium.defined(terrainProvider)
      && Cesium.defined(terrainProvider.availability)) {
      const position = new Cesium.Cartographic(cartographic.longitude, cartographic.latitude);
      this.timer_ = setTimeout(() => {
        this.timer_ = null;
        Cesium.sampleTerrainMostDetailed(terrainProvider, [position])
          .then((samples) => samples[0].height)
          .catch(() => undefined)
          .then((height) => this.applyElevation_(requestId, height));
      }, ELEVATION_DELAY);
    }
  }

  /**
   * Este método aplica la altura consultada si corresponde a la última posición.
   * @private
   * @function
   * @param {Number} requestId Identificador de la consulta.
   * @param {Number|undefined} height Altura o undefined si no hay datos.
   */
  applyElevation_(requestId, height) {
    if (requestId === this.requestId_ && !this.destroyed_) {
      this.elevation_ = Number.isFinite(height) ? height : null;
      this.render_();
    }
  }

  /**
   * Este método pinta el indicador si su contenido ha cambiado.
   * @private
   * @function
   */
  render_() {
    let html = '';
    if (this.coordinate_ !== undefined) {
      html = this.formatPosition_(this.coordinate_, this.elevation_);
    }
    if (html !== this.renderedHTML_) {
      this.element_.innerHTML = html;
      this.renderedHTML_ = html;
    }
  }

  /**
   * Este método destruye el indicador: elimina los eventos del ratón, la consulta de
   * altura pendiente y el elemento.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.destroyed_ = true;
    this.requestId_ += 1;
    clearTimeout(this.timer_);
    this.timer_ = null;
    if (!this.handler_.isDestroyed()) {
      this.handler_.destroy();
    }
    this.element_.remove();
  }
}

export default Mouse;
