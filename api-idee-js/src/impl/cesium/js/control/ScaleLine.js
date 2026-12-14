/**
 * @module IDEE/impl/control/ScaleLine
 */
import {
  Cartesian2,
  Cartographic,
  EllipsoidGeodesic,
  Matrix4,
  defined,
} from 'cesium';
import Exception from 'IDEE/exception/exception';
import { getValue } from 'IDEE/i18n/language';
import Control from './Control';

/**
 * Primeras cifras de las distancias que se representan: 1, 2 y 5 por potencias de diez.
 * @const
 * @type {Array<Number>}
 */
const LEADING_DIGITS = [1, 2, 5];

/**
 * Resolución de pantalla de referencia de OGC (0,28 mm por píxel).
 * @const
 * @type {Number}
 */
const DEFAULT_DPI = 25.4 / 0.28;

/**
 * Metros de un grado de arco sobre la esfera de radio 6370997 m.
 * @const
 * @type {Number}
 */
const METERS_PER_DEGREE = (2 * Math.PI * 6370997) / 360;

/**
 * Unidades admitidas.
 * @const
 * @type {Array<String>}
 */
const UNITS = ['degrees', 'imperial', 'nautical', 'metric', 'us'];

/**
 * Filas del lienzo, en proporción de su altura, donde se busca la superficie para medir.
 * @const
 * @type {Array<Number>}
 */
const REFERENCE_ROWS = [0.5, 0.75, 0.9];

/**
 * Este método comprueba que unas unidades son válidas.
 * @param {String} units Unidades.
 * @returns {String} Las mismas unidades.
 */
const checkUnits = (units) => {
  if (!UNITS.includes(units)) {
    Exception(`${getValue('exception').scaleline_units} ${units}`);
  }
  return units;
};

/**
 * Este método pasa una resolución en metros por píxel a la unidad que se muestra y elige
 * su sufijo.
 * @param {Number} metersPerPixel Metros por píxel.
 * @param {String} units Unidades.
 * @param {Number} minWidth Anchura mínima en píxeles.
 * @returns {{pointResolution: Number, suffix: String}} Resolución en la unidad mostrada y
 * su sufijo.
 */
const toDisplayUnits = (metersPerPixel, units, minWidth) => {
  const nominalCount = minWidth * metersPerPixel;
  let pointResolution = metersPerPixel;
  let suffix;
  if (units === 'degrees') {
    pointResolution = metersPerPixel / METERS_PER_DEGREE;
    if (nominalCount < METERS_PER_DEGREE / 60) {
      suffix = '″';
      pointResolution *= 3600;
    } else if (nominalCount < METERS_PER_DEGREE) {
      suffix = '′';
      pointResolution *= 60;
    } else {
      suffix = '°';
    }
  } else if (units === 'imperial') {
    if (nominalCount < 0.9144) {
      suffix = 'in';
      pointResolution /= 0.0254;
    } else if (nominalCount < 1609.344) {
      suffix = 'ft';
      pointResolution /= 0.3048;
    } else {
      suffix = 'mi';
      pointResolution /= 1609.344;
    }
  } else if (units === 'nautical') {
    suffix = 'NM';
    pointResolution /= 1852;
  } else if (units === 'us') {
    if (nominalCount < 0.9144) {
      suffix = 'in';
      pointResolution *= 39.37;
    } else if (nominalCount < 1609.344) {
      suffix = 'ft';
      pointResolution /= 0.30480061;
    } else {
      suffix = 'mi';
      pointResolution /= 1609.3472;
    }
  } else if (nominalCount < 1e-6) {
    suffix = 'nm';
    pointResolution *= 1e9;
  } else if (nominalCount < 0.001) {
    suffix = 'μm';
    pointResolution *= 1000000;
  } else if (nominalCount < 1) {
    suffix = 'mm';
    pointResolution *= 1000;
  } else if (nominalCount < 1000) {
    suffix = 'm';
  } else {
    suffix = 'km';
    pointResolution /= 1000;
  }
  return { pointResolution, suffix };
};

/**
 * Este método elige la distancia que representa la escala: la primera de la serie 1, 2, 5
 * por potencias de diez cuya longitud llega a minWidth sin pasar de maxWidth.
 * @param {Number} metersPerPixel Metros por píxel.
 * @param {Object} options Unidades, anchura mínima y anchura máxima en píxeles.
 * @returns {Object} Distancia (count) en la unidad mostrada, su sufijo, sus decimales y su
 * longitud (width) en píxeles.
 */
const selectScale = (metersPerPixel, { units, minWidth, maxWidth }) => {
  const { pointResolution, suffix } = toDisplayUnits(metersPerPixel, units, minWidth);
  let i = 3 * Math.floor(Math.log10(minWidth * pointResolution));
  let previous;
  let selected;
  while (selected === undefined) {
    const decimalCount = Math.floor(i / 3);
    const count = LEADING_DIGITS[((i % 3) + 3) % 3] * (10 ** decimalCount);
    const current = { count, decimalCount, width: Math.round(count / pointResolution) };
    if (maxWidth !== undefined && current.width >= maxWidth) {
      selected = previous ?? current;
    } else if (current.width >= minWidth) {
      selected = current;
    }
    previous = current;
    i += 1;
  }
  return { ...selected, suffix };
};

/**
 * @typedef {Object} module:IDEE/impl/control/ScaleLine~Options
 * @api
 * @property {String} [units='metric'] Unidades: 'degrees', 'imperial', 'nautical', 'metric'
 * o 'us'.
 * @property {Number} [minWidth=64] Anchura mínima en píxeles (a 90,71 dpi).
 * @property {Number} [maxWidth] Anchura máxima en píxeles (a 90,71 dpi).
 * @property {Number} [dpi] DPI del dispositivo de salida.
 * @property {Boolean} [bar=false] Dibuja una barra por tramos en lugar de una línea.
 * @property {Number} [steps=4] Número de tramos de la barra.
 * @property {Boolean} [text=false] Muestra la escala numérica sobre la barra.
 * @property {String} [className] Clase CSS que se añade a la escala; la parte interior
 * recibe la misma clase con el sufijo "-inner".
 */

/**
 * @classdesc
 * Implementación para Cesium del control de escala gráfica.
 *
 * @api
 * @extends {IDEE.impl.Control}
 */
class ScaleLine extends Control {
  /**
   * Constructor principal de la clase.
   *
   * @constructor
   * @param {module:IDEE/impl/control/ScaleLine~Options} options Opciones del control.
   * @api
   */
  constructor(options = {}) {
    super();

    /**
     * Unidades de la escala.
     * @private
     * @type {String}
     */
    this.units_ = checkUnits(options.units || 'metric');

    /**
     * Opciones de dibujo.
     * @private
     * @type {Object}
     */
    this.options_ = {
      minWidth: options.minWidth !== undefined ? options.minWidth : 64,
      maxWidth: options.maxWidth,
      dpi: options.dpi,
      bar: options.bar || false,
      steps: options.steps || 4,
      text: options.text || false,
      className: options.className,
    };

    /**
     * Escala dibujada y su contenido.
     * @private
     * @type {HTMLElement|null}
     */
    this.scaleElement_ = null;

    /**
     * Parte interior de la escala, cuya anchura es la longitud representada.
     * @private
     * @type {HTMLElement|null}
     */
    this.innerElement_ = null;

    /**
     * Último contenido, anchura y visibilidad dibujados.
     * @private
     * @type {Object}
     */
    this.rendered_ = { html: null, width: null, visible: null };

    /**
     * Vista de la última medida: matriz de la cámara y tamaño del lienzo.
     * @private
     * @type {Object|null}
     */
    this.measuredView_ = null;

    /**
     * Funciones que dan de baja los escuchadores de la escena.
     * @private
     * @type {Array<function()>}
     */
    this.removeListeners_ = [];
  }

  /**
   * Este método añade el control al mapa, crea la escala dentro de su plantilla y la
   * actualiza cuando cambia la vista.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {HTMLElement} element Plantilla del control.
   * @api
   */
  addTo(map, element) {
    super.addTo(map, element);
    const kind = this.options_.bar ? 'bar' : 'line';
    this.scaleElement_ = document.createElement('div');
    this.scaleElement_.className = `m-scaleline-${kind}`;
    this.scaleElement_.setAttribute('role', 'img');
    this.innerElement_ = document.createElement('div');
    this.innerElement_.className = `m-scaleline-${kind}-inner`;
    if (this.options_.className) {
      this.scaleElement_.classList.add(this.options_.className);
      this.innerElement_.classList.add(`${this.options_.className}-inner`);
    }
    this.scaleElement_.appendChild(this.innerElement_);
    element.appendChild(this.scaleElement_);

    const { scene } = map.getMapImpl();
    this.removeListeners_ = [
      scene.postRender.addEventListener(() => this.updateIfViewChanged_()),
      scene.globe.tileLoadProgressEvent.addEventListener((pendingTiles) => {
        if (pendingTiles === 0) {
          this.measuredView_ = null;
        }
      }),
    ];
    this.update_();
  }

  /**
   * Este método devuelve las unidades de la escala.
   *
   * @public
   * @function
   * @returns {String} Unidades.
   * @api
   */
  getUnits() {
    return this.units_;
  }

  /**
   * Este método cambia las unidades de la escala y la vuelve a dibujar.
   *
   * @public
   * @function
   * @param {String} units 'degrees', 'imperial', 'nautical', 'metric' o 'us'.
   * @api
   */
  setUnits(units) {
    this.units_ = checkUnits(units);
    if (this.facadeMap_) {
      this.update_();
    }
  }

  /**
   * Este método vuelve a medir la escala solo si se ha movido la cámara, ha cambiado el
   * tamaño del lienzo o se ha refinado el terreno desde la última medida.
   *
   * @private
   * @function
   */
  updateIfViewChanged_() {
    const { camera, canvas } = this.facadeMap_.getMapImpl().scene;
    const view = this.measuredView_;
    if (view === null
      || view.width !== canvas.clientWidth
      || view.height !== canvas.clientHeight
      || !Matrix4.equals(view.matrix, camera.viewMatrix)) {
      this.update_();
    }
  }

  /**
   * Este método mide la escala de la vista actual y la dibuja.
   *
   * @private
   * @function
   */
  update_() {
    const { camera, canvas } = this.facadeMap_.getMapImpl().scene;
    this.measuredView_ = {
      matrix: Matrix4.clone(camera.viewMatrix),
      width: canvas.clientWidth,
      height: canvas.clientHeight,
    };
    this.render_(this.computeScale_());
  }

  /**
   * Este método calcula la escala en la primera fila de referencia donde se puede medir.
   *
   * @private
   * @function
   * @returns {Object|null} Escala o null si no hay ninguna medida válida.
   */
  computeScale_() {
    const { canvas } = this.facadeMap_.getMapImpl().scene;
    const { minWidth, maxWidth, dpi } = this.options_;
    const dpiRatio = (dpi || DEFAULT_DPI) / DEFAULT_DPI;
    const options = {
      units: this.units_,
      minWidth: minWidth * dpiRatio,
      maxWidth: maxWidth !== undefined ? maxWidth * dpiRatio : undefined,
    };
    return REFERENCE_ROWS.reduce(
      (scale, ratio) => scale ?? this.scaleAtRow_(canvas.clientHeight * ratio, options),
      null,
    );
  }

  /**
   * Este método calcula la escala en una fila del lienzo.
   *
   * @private
   * @function
   * @param {Number} y Fila del lienzo en píxeles.
   * @param {Object} options Unidades, anchura mínima y anchura máxima en píxeles.
   * @returns {Object|null} Escala o null si no se puede medir en esa fila.
   */
  scaleAtRow_(y, options) {
    const metersPerPixel = this.measure_(y, options.minWidth);
    let scale = metersPerPixel === undefined
      ? null
      : { ...selectScale(metersPerPixel, options), metersPerPixel };
    let stable = false;
    let attempts = 0;
    while (scale !== null && !stable && attempts < 3) {
      const measured = this.measure_(y, scale.width);
      if (measured === undefined) {
        scale = null;
      } else {
        const next = selectScale(measured, options);
        stable = next.count === scale.count && Math.abs(next.width - scale.width) < 1;
        scale = { ...next, metersPerPixel: measured };
      }
      attempts += 1;
    }
    return scale;
  }

  /**
   * Este método mide los metros por píxel de un segmento horizontal centrado en el lienzo.
   *
   * @private
   * @function
   * @param {Number} y Fila del lienzo en píxeles.
   * @param {Number} widthPx Longitud del segmento en píxeles.
   * @returns {Number|undefined} Metros por píxel o undefined si algún extremo no está
   * sobre el globo o el segmento no cabe en el lienzo.
   */
  measure_(y, widthPx) {
    const { canvas, globe } = this.facadeMap_.getMapImpl().scene;
    const x = canvas.clientWidth / 2;
    const half = widthPx / 2;
    const fits = widthPx > 0 && x - half >= 0 && x + half <= canvas.clientWidth;
    const start = fits ? this.pickCartographic_(new Cartesian2(x - half, y)) : undefined;
    const end = start !== undefined
      ? this.pickCartographic_(new Cartesian2(x + half, y))
      : undefined;
    let metersPerPixel;
    if (end !== undefined) {
      const distance = new EllipsoidGeodesic(start, end, globe.ellipsoid).surfaceDistance;
      if (Number.isFinite(distance) && distance > 0) {
        metersPerPixel = distance / widthPx;
      }
    }
    return metersPerPixel;
  }

  /**
   * Este método obtiene el punto de la superficie bajo un píxel.
   *
   * @private
   * @function
   * @param {Cesium.Cartesian2} pixel Píxel del lienzo.
   * @returns {Cesium.Cartographic|undefined} Punto o undefined si no está sobre el globo.
   */
  pickCartographic_(pixel) {
    const { scene } = this.facadeMap_.getMapImpl();
    const { camera, globe } = scene;
    const ray = camera.getPickRay(pixel);
    let position = defined(ray) ? globe.pick(ray, scene) : undefined;
    if (!defined(position)) {
      position = camera.pickEllipsoid(pixel, globe.ellipsoid);
    }
    return defined(position) ? Cartographic.fromCartesian(position, globe.ellipsoid) : undefined;
  }

  /**
   * Este método dibuja la escala. Sin medida válida oculta la escala.
   *
   * @private
   * @function
   * @param {Object|null} scale Escala.
   */
  render_(scale) {
    const visible = scale !== null;
    if (visible) {
      const decimals = scale.decimalCount < 0 ? -scale.decimalCount : 0;
      const label = `${scale.count.toFixed(decimals)} ${scale.suffix}`;
      const html = this.options_.bar ? this.createScaleBar_(scale) : label;
      if (html !== this.rendered_.html) {
        if (this.options_.bar) {
          this.innerElement_.innerHTML = html;
        } else {
          this.innerElement_.textContent = label;
        }
        this.scaleElement_.setAttribute('aria-label', `${getValue('scaleline').title}: ${label}`);
        this.rendered_.html = html;
      }
      if (scale.width !== this.rendered_.width) {
        this.innerElement_.style.width = `${scale.width}px`;
        this.rendered_.width = scale.width;
      }
    }
    if (visible !== this.rendered_.visible) {
      this.scaleElement_.style.display = visible ? '' : 'none';
      this.rendered_.visible = visible;
    }
  }

  /**
   * Este método crea el contenido de la barra por tramos.
   *
   * @private
   * @function
   * @param {Object} scale Escala.
   * @returns {String} HTML de la barra.
   */
  createScaleBar_(scale) {
    const {
      count, suffix, width, metersPerPixel,
    } = scale;
    const { steps, text, dpi } = this.options_;
    const stepWidth = width / steps;
    const marker = (position) => {
      const top = position === 'absolute' ? 3 : -10;
      return `<div class="m-scaleline-step-marker" style="position: ${position}; top: ${top}px;"></div>`;
    };
    const stepText = (index, isLast) => {
      const length = index === 0 ? 0 : Math.round((count / steps) * index * 100) / 100;
      const lengthString = index === 0 ? `${length}` : `${length} ${suffix}`;
      const margin = index === 0 ? -3 : -stepWidth;
      const minWidth = index === 0 ? 0 : stepWidth * 2;
      const left = isLast ? `${width}px` : 'unset';
      const align = index === 0 ? 'left' : 'center';
      return `<div class="m-scaleline-step-text" style="margin-left: ${margin}px; text-align: ${align}; min-width: ${minWidth}px; left: ${left};">${lengthString}</div>`;
    };
    const bars = Array.from({ length: steps }, (value, index) => {
      const parity = index % 2 === 0 ? 'odd' : 'even';
      const label = index % 2 === 0 || steps === 2 ? stepText(index, false) : '';
      return `<div><div class="m-scaleline-singlebar m-scaleline-singlebar-${parity}" style="width: ${stepWidth}px;"></div>${marker('relative')}${label}</div>`;
    });
    let mapScale = '';
    if (text) {
      const resolutionScale = metersPerPixel * (1000 / 25.4) * (dpi || DEFAULT_DPI);
      const ratio = resolutionScale < 1
        ? `${Math.round(1 / resolutionScale).toLocaleString()} : 1`
        : `1 : ${Math.round(resolutionScale).toLocaleString()}`;
      mapScale = `<div class="m-scaleline-text" style="width: ${width}px;">${ratio}</div>`;
    }
    return `${mapScale}${marker('absolute')}${bars.join('')}${stepText(steps, true)}`;
  }

  /**
   * Este método destruye el control.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.removeListeners_.forEach((remove) => remove());
    this.removeListeners_ = [];
    this.measuredView_ = null;
    this.scaleElement_ = null;
    this.innerElement_ = null;
    super.destroy();
  }
}

export default ScaleLine;
