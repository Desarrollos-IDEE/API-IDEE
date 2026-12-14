/**
 * @module IDEE/control/InfocoordinatesControl
 */
import InfocoordinatesImplControl from 'impl/infocoordinatescontrol';
import template from 'templates/infocoordinates';
import { getValue } from './i18n/language';
import { degreesToStringHDMS, formatUTMCoordinate, readAltitudeFromElevationProcess } from './utils';

/* global navigator */
/* global FileReader */
/* global MouseEvent */
const NO_DATA_VALUE = -9999;

/**
 * @typedef {Object} InfocoordinatesPoint
 * @property {Number} id Identificador estable del punto. No se reutiliza.
 * @property {Array<Number>} coordinate Coordenadas [x, y] en el sistema de captura.
 * @property {String} srs Sistema de referencia del mapa al capturar el punto.
 * @property {Number|null|undefined} altitude Altitud en metros, null si el servicio no
 * tiene datos y undefined mientras se consulta.
 */

export default class InfocoordinatesControl extends IDEE.Control {
  /**
   * @classdesc
   * Main constructor of the class. Creates a PluginControl
   * control
   *
   * @constructor
   * @extends {IDEE.Control}
   * @api stable
   */
  constructor(options = {}) {
    if (IDEE.utils.isUndefined(InfocoordinatesImplControl)
      || (IDEE.utils.isObject(InfocoordinatesImplControl)
      && IDEE.utils.isNullOrEmpty(Object.keys(InfocoordinatesImplControl)))) {
      IDEE.exception(getValue('exception.impl'));
    }
    const impl = new InfocoordinatesImplControl();
    super('Infocoordinates', impl, options);
    this.decimalGEOcoord_ = options.decimalGEOcoord;
    this.decimalUTMcoord_ = options.decimalUTMcoord;
    this.helpUrl = options.helpUrl;
    this.outputDownloadFormat = options.outputDownloadFormat;
    this.selectedProjection = null;
    this.isProjGeographic = false;
    this.displayON = false;
    this.epsgResults = options.epsgResults;
    this.epsgResultsTemplate = null;

    /**
     * Puntos capturados, en el orden en que se numeran.
     * @private
     * @type {Array<InfocoordinatesPoint>}
     */
    this.points_ = [];

    /**
     * Identificador del próximo punto.
     * @private
     * @type {Number}
     */
    this.nextPointId_ = 1;

    /**
     * Identificador del punto elegido.
     * @private
     * @type {Number|null}
     */
    this.selectedId_ = null;

    /**
     * Selector del sistema de referencia. No existe si se indica epsgResults.
     * @private
     * @type {IDEE.ui.SelectEditable|null}
     */
    this.selectEditable_ = null;

    /**
     * Handler de la tecla Escape.
     * @private
     * @type {function(KeyboardEvent)}
     */
    this.onKeyUp_ = (evt) => this.checkEscKey(evt);
  }

  /**
   * This function creates the view
   *
   * @public
   * @function
   * @param {IDEE.Map} map to add the control
   * @api stable
   */
  async createView(map) {
    this.selectedProjection = map.getProjection().code;
    this.isProjGeographic = this.isGeographic_(this.selectedProjection);

    if (this.epsgResults) {
      await this.validateEpsgResults_();
    }

    const html = IDEE.template.compileSync(template, {
      vars: {
        hasEpsgResults: !!this.epsgResults,
        epsgResultsTemplate: this.epsgResultsTemplate,
        hasHelp: this.helpUrl !== undefined && IDEE.utils.isUrl(this.helpUrl),
        helpUrl: this.helpUrl,
        datum: this.getDatum_(this.selectedProjection),
        geographicProj: this.isProjGeographic,
        translations: {
          plugin: getValue('plugin'),
          help: getValue('help'),
          title: getValue('title'),
          point: getValue('point'),
          datum: getValue('datum'),
          latitude: getValue('latitude'),
          longitude: getValue('longitude'),
          formatCoordinates: getValue('formatCoordinates'),
          coordX: getValue('coordX'),
          coordY: getValue('coordY'),
          altitude: getValue('altitude'),
          removePoint: getValue('removePoint'),
          removeAllPoints: getValue('removeAllPoints'),
          importAllPoints: getValue('importAllPoints'),
          copyLatLon: getValue('copyLatLon'),
          copyxy: getValue('copyxy'),
          copyAllPoints: getValue('copyAllPoints'),
          displayONAllPoints: getValue('displayONAllPoints'),
          displayOFFAllPoints: getValue('displayOFFAllPoints'),
        },
      },
    });

    this.accessibilityTab(html);

    html.querySelector('#m-infocoordinates-buttonRemoveAllPoints').addEventListener('click', () => this.removeAllPoints());
    html.querySelector('#m-infocoordinates-buttonImportAllPoints').addEventListener('click', () => this.importAllPoints());
    html.querySelector('#m-infocoordinates-buttonCopyAllPoints').addEventListener('click', () => this.copyAllPoints());
    html.querySelector('#m-infocoordinates-buttonDisplayAllPoints').addEventListener('click', () => this.displayAllPoints());
    html.querySelector('#m-infocoordinates-buttonConversorFormat').addEventListener('change', () => this.changeFormat_());
    html.querySelector('#m-infocoordinates-buttonRemovePoint').addEventListener('click', () => this.removePoint());

    if (this.epsgResults) {
      html.querySelectorAll('.m-infocoordinates-copylatlon-btn').forEach((btn) => {
        btn.addEventListener('click', () => this.copylatlonMulti(btn.dataset.epsg));
      });
      html.querySelectorAll('.m-infocoordinates-copyxy-btn').forEach((btn) => {
        btn.addEventListener('click', () => this.copyxyMulti(btn.dataset.epsg));
      });
    } else {
      this.renderSelector_(html.querySelector('#m-infocoordinates-comboDatum'));
      html.querySelector('#m-infocoordinates-copylatlon').addEventListener('click', () => this.copylatlon());
      html.querySelector('#m-infocoordinates-copyxy').addEventListener('click', () => this.copyxy());
    }

    const helpBtn = html.querySelector('#m-infocoordinates-help-icon');
    if (helpBtn) helpBtn.addEventListener('click', () => this.showHelp());

    return html;
  }

  /**
   * Este método se queda con los códigos válidos de epsgResults y avisa de los que no lo
   * son en un único diálogo. Si no queda ninguno, se usa el selector.
   *
   * @private
   * @function
   */
  async validateEpsgResults_() {
    const impl = this.getImpl();
    const results = await Promise.all(this.epsgResults.map((epsg) => impl.ensureProjection(epsg)));
    const invalid = this.epsgResults.filter((epsg, index) => !results[index]);
    if (invalid.length > 0) {
      IDEE.dialog.error(`${getValue('exception.epsgResultsInvalid')} ${invalid.join(', ')}`);
    }
    const valid = this.epsgResults.filter((epsg, index) => results[index]);
    this.epsgResults = valid.length > 0 ? valid : null;
    if (this.epsgResults) {
      this.epsgResultsTemplate = this.epsgResults.map((code) => ({
        code,
        safeCode: code.replace(':', '-'),
        isGeo: this.isGeographic_(code),
      }));
    }
  }

  /**
   * Este método crea el selector del sistema de referencia con las proyecciones
   * disponibles. Si ya existe, lo sustituye.
   *
   * @private
   * @function
   * @param {HTMLElement} container Contenedor del selector.
   */
  renderSelector_(container) {
    if (this.selectEditable_ !== null) {
      this.selectEditable_.destroy();
    }
    this.selectEditable_ = new IDEE.ui.SelectEditable({
      id: 'm-infocoordinates-epsg',
      items: this.getImpl().getSupportedProjections().map((projection) => projection.codes[0]),
      value: this.selectedProjection,
      item: 'EPSG',
      label: getValue('select_srs'),
      order: this.order,
      onSelect: (value) => this.changeSRS(value),
      onCreate: (value) => this.changeSRS(value, true),
    }).mount(container);
  }

  /**
   * Este método cambia el sistema de referencia en que se muestran los puntos. Si el
   * código no es válido, avisa y mantiene el anterior.
   *
   * @public
   * @function
   * @param {String} value Código EPSG, con o sin el prefijo "EPSG:".
   * @param {Boolean} [rebuild] Rehace el selector para que incluya el código nuevo.
   * @api
   */
  async changeSRS(value, rebuild = false) {
    const srs = value.startsWith('EPSG:') ? value : `EPSG:${value}`;
    const available = await this.getImpl().ensureProjection(srs);
    if (this.selectEditable_ !== null) {
      if (available) {
        this.selectedProjection = srs;
        this.isProjGeographic = this.isGeographic_(srs);
        if (rebuild) {
          this.renderSelector_(this.getElement().querySelector('#m-infocoordinates-comboDatum'));
        }
        this.renderCoordinates_();
        this.refreshAnnotations_();
      } else {
        IDEE.dialog.error(`${getValue('exception.srs')} ${this.selectedProjection}`);
        this.selectEditable_.setValue(this.selectedProjection);
      }
    }
  }

  /**
   * This function is called on the control activation
   *
   * @public
   * @function
   * @api stable
   */
  activate() {
    this.invokeEscKey();
    this.map.on(IDEE.evt.CLICK, this.addPoint, this);
    document.body.style.cursor = 'crosshair';
    this.map.getFeatureHandler().deactivate();
    document.addEventListener('keyup', this.onKeyUp_);
  }

  /**
   * Este método cierra el panel al pulsar Escape.
   *
   * @public
   * @function
   * @param {KeyboardEvent} evt Evento de teclado.
   * @api
   */
  checkEscKey(evt) {
    const panelElement = document.querySelector('div.m-panel.m-plugin-infocoordinates');
    if (evt.key === 'Escape' && panelElement !== null && panelElement.classList.contains('opened')) {
      const buttonElement = panelElement.querySelector('button');
      if (buttonElement !== null) {
        buttonElement.click();
      }
    }
  }

  /**
   * Este método simula la tecla Escape para que se cierren los paneles de otras
   * herramientas.
   *
   * @public
   * @function
   * @api
   */
  invokeEscKey() {
    document.dispatchEvent(new window.KeyboardEvent('keyup', {
      key: 'Escape',
      keyCode: 27,
      code: '',
      which: 69,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
    }));
  }

  /**
   * This function is called on the control deactivation
   *
   * @public
   * @function
   * @api stable
   */
  deactivate() {
    document.removeEventListener('keyup', this.onKeyUp_);
    this.map.un(IDEE.evt.CLICK, this.addPoint, this);
    document.body.style.cursor = 'default';
    this.map.getFeatureHandler().activate();
  }

  /**
   * Este método añade el punto pulsado, lo elige y consulta su altitud.
   *
   * @public
   * @function
   * @param {Object} evt Evento CLICK del mapa, con las coordenadas en coord.
   * @api
   */
  addPoint(evt) {
    const point = {
      id: this.nextPointId_,
      coordinate: [evt.coord[0], evt.coord[1]],
      srs: this.map.getProjection().code,
      altitude: undefined,
    };
    this.nextPointId_ += 1;
    this.points_.push(point);
    this.openTab(point.id);
    const tabs = this.getElement().querySelector('.m-infocoordinates-tabs');
    tabs.scrollTop = tabs.scrollHeight;
    this.queryAltitude_(point);
  }

  /**
   * Este método consulta la altitud de un punto y la guarda en el modelo.
   * Las coordenadas geográficas se envían en EPSG:3857.
   *
   * @private
   * @function
   * @param {InfocoordinatesPoint} point Punto.
   */
  queryAltitude_(point) {
    const geographic = this.isGeographic_(point.srs);
    const crs = geographic ? 'EPSG:3857' : point.srs;
    const coordinate = geographic
      ? this.getImpl().transform(point.coordinate, point.srs, crs)
      : point.coordinate;
    readAltitudeFromElevationProcess(coordinate, crs.split(':')[1]).then((altitude) => {
      const target = this.points_.find((candidate) => candidate.id === point.id);
      if (target !== undefined) {
        target.altitude = !altitude || altitude === NO_DATA_VALUE ? null : Number(altitude);
        if (target.id === this.selectedId_) {
          this.renderAltitude_();
        }
        this.refreshAnnotations_();
      }
    });
  }

  /**
   * Este método elige un punto y muestra sus datos.
   *
   * @public
   * @function
   * @param {Number} id Identificador del punto.
   * @api
   */
  openTab(id) {
    this.selectedId_ = id;
    if (this.displayON) {
      this.removeAllDisplaysPoints();
    }
    this.render_();
  }

  /**
   * Este método elimina el punto elegido y elige el último. Si es el único, los elimina
   * todos.
   *
   * @public
   * @function
   * @api
   */
  removePoint() {
    if (this.points_.length > 1) {
      this.points_ = this.points_.filter((point) => point.id !== this.selectedId_);
      this.openTab(this.points_[this.points_.length - 1].id);
    } else {
      this.removeAllPoints();
    }
  }

  /**
   * Este método elimina todos los puntos y reinicia la numeración.
   *
   * @public
   * @function
   * @api
   */
  removeAllPoints() {
    if (this.displayON) {
      this.removeAllDisplaysPoints();
    }
    this.points_ = [];
    this.selectedId_ = null;
    this.render_();
  }

  /**
   * Este método devuelve el estado del control como datos planos:
   * los puntos en EPSG:4326 con su altitud, la posición del punto elegido, el sistema de
   * referencia, el formato GMS y si se muestran las coordenadas sobre el mapa.
   *
   * @public
   * @function
   * @returns {Object} Estado.
   * @api
   */
  getState() {
    const impl = this.getImpl();
    const selected = this.points_.findIndex((point) => point.id === this.selectedId_);
    return {
      points: this.points_.map((point) => ({
        coordinate: impl.transform(point.coordinate, point.srs, 'EPSG:4326'),
        altitude: point.altitude,
      })),
      selected: selected === -1 ? null : selected,
      srs: this.selectedProjection,
      gms: Boolean(this.getElement()) && this.isGMS_(),
      displayON: this.displayON,
    };
  }

  /**
   * Este método restaura un estado devuelto por getState.
   *
   * @public
   * @function
   * @param {Object} state Estado.
   * @api
   */
  setState(state) {
    if (this.getElement()) {
      this.applyState_(state);
    } else {
      this.once(IDEE.evt.ADDED_TO_MAP, () => this.applyState_(state));
    }
  }

  /**
   * Este método rehace el modelo y la vista a partir de un estado.
   *
   * @private
   * @function
   * @param {Object} state Estado.
   */
  applyState_(state) {
    const points = Array.isArray(state.points) ? state.points : [];
    this.points_ = points.map(({ coordinate, altitude }, index) => ({
      id: this.nextPointId_ + index,
      coordinate: [coordinate[0], coordinate[1]],
      srs: 'EPSG:4326',
      altitude,
    }));
    this.nextPointId_ += this.points_.length;

    const srsAvailable = this.getImpl().getSupportedProjections()
      .some((projection) => projection.codes.includes(state.srs));
    if (this.selectEditable_ !== null && srsAvailable) {
      this.selectedProjection = state.srs;
      this.isProjGeographic = this.isGeographic_(state.srs);
      this.selectEditable_.setValue(state.srs);
    }
    const gmsButton = this.getElement().querySelector('#m-infocoordinates-buttonConversorFormat');
    gmsButton.checked = state.gms === true;

    const selected = Number.isInteger(state.selected) ? this.points_[state.selected] : undefined;
    const point = selected || this.points_[this.points_.length - 1];
    this.selectedId_ = point ? point.id : null;
    this.render_();
    this.points_
      .filter(({ altitude }) => altitude === undefined)
      .forEach((pending) => this.queryAltitude_(pending));
    if (state.displayON === true && this.points_.length > 0) {
      this.displayAllPoints();
    }
  }

  /**
   * Este método muestra u oculta las coordenadas de todos los puntos sobre el mapa.
   *
   * @public
   * @function
   * @api
   */
  displayAllPoints() {
    if (this.displayON) {
      this.removeAllDisplaysPoints();
    } else {
      this.displayON = true;
      this.refreshAnnotations_();
      this.renderDisplayButton_();
    }
  }

  /**
   * Este método oculta las coordenadas de los puntos sobre el mapa.
   *
   * @public
   * @function
   * @api
   */
  removeAllDisplaysPoints() {
    this.displayON = false;
    this.getImpl().hideAnnotations();
    this.renderDisplayButton_();
  }

  /**
   * Este método vuelve a pintar las coordenadas de los puntos sobre el mapa si se están
   * mostrando.
   *
   * @private
   * @function
   */
  refreshAnnotations_() {
    if (this.displayON) {
      this.getImpl().showAnnotations(this.getAnnotations_());
    }
  }

  /**
   * Este método calcula las líneas de texto que se muestran junto a cada punto.
   *
   * @private
   * @function
   * @returns {Array<Object>} Anotaciones: id, coordinate, srs y lines.
   */
  getAnnotations_() {
    const gms = this.isGMS_();
    return this.points_.map((point, index) => {
      let coordinates;
      if (this.epsgResults) {
        coordinates = this.epsgResultsTemplate.map(({ code, isGeo }) => {
          const values = this.getDisplayValues_(point, code, gms);
          return isGeo
            ? `${code}: ${values.longitude}, ${values.latitude}`
            : `${code}: X=${values.x} Y=${values.y}`;
        });
      } else {
        const values = this.getDisplayValues_(point, this.selectedProjection, gms);
        coordinates = this.isProjGeographic
          ? [`X: ${values.longitude}`, `Y: ${values.latitude}`]
          : [`X: ${values.x}`, `Y: ${values.y}`];
      }
      return {
        id: point.id,
        coordinate: point.coordinate,
        srs: point.srs,
        lines: [
          `${getValue('point')} ${index + 1}`,
          ...coordinates,
          `${getValue('altitude')} ${this.formatAltitude_(point.altitude)}`,
        ],
      };
    });
  }

  /**
   * Este método vuelve a pintar las coordenadas al cambiar entre grados decimales y
   * sexagesimales.
   *
   * @private
   * @function
   */
  changeFormat_() {
    this.renderCoordinates_();
    this.refreshAnnotations_();
  }

  /**
   * Este método pinta el panel y los puntos a partir del modelo.
   *
   * @private
   * @function
   */
  render_() {
    this.renderTabs_();
    this.renderButtons_();
    this.renderCoordinates_();
    this.renderAltitude_();
    this.getImpl().drawPoints(this.points_, this.selectedId_);
  }

  /**
   * Este método pinta una pestaña numerada por punto.
   *
   * @private
   * @function
   */
  renderTabs_() {
    const tabs = this.getElement().querySelector('.m-infocoordinates-tabs');
    tabs.innerHTML = '';
    this.points_.forEach((point, index) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.id = `tablink${index + 1}`;
      tab.className = point.id === this.selectedId_ ? 'tablinks active' : 'tablinks';
      tab.setAttribute('tabindex', this.order);
      tab.textContent = index + 1;
      tab.addEventListener('click', () => this.openTab(point.id));
      tabs.appendChild(tab);
    });
  }

  /**
   * Este método muestra los botones que actúan sobre los puntos solo si hay alguno.
   *
   * @private
   * @function
   */
  renderButtons_() {
    const empty = this.points_.length === 0;
    this.getElement().querySelectorAll([
      '#m-infocoordinates-buttonRemovePoint',
      '#m-infocoordinates-copylatlon',
      '#m-infocoordinates-copyxy',
      '.m-infocoordinates-div-footerButtons > div',
    ].join(', ')).forEach((element) => element.classList.toggle('noDisplay', empty));
  }

  /**
   * Este método pinta el botón que muestra u oculta las coordenadas sobre el mapa.
   *
   * @private
   * @function
   */
  renderDisplayButton_() {
    const button = this.getElement().querySelector('#m-infocoordinates-buttonDisplayAllPoints');
    button.classList.toggle('hidden', this.displayON);
    button.title = getValue(this.displayON ? 'displayOFFAllPoints' : 'displayONAllPoints');
  }

  /**
   * Este método pinta el número, el datum y las coordenadas del punto elegido.
   *
   * @private
   * @function
   */
  renderCoordinates_() {
    const element = this.getElement();
    const point = this.getSelectedPoint_();
    const gmsButton = element.querySelector('#m-infocoordinates-buttonConversorFormat');
    const setText = (id, text) => {
      element.querySelector(`#${id}`).textContent = text;
    };
    setText('m-infocoordinates-point', point === undefined ? '--' : this.points_.indexOf(point) + 1);
    if (this.epsgResults) {
      gmsButton.disabled = point === undefined || !this.epsgResultsTemplate.some((e) => e.isGeo);
      this.epsgResultsTemplate.forEach(({ code, safeCode, isGeo }) => {
        const values = this.getDisplayValues_(point, code, gmsButton.checked);
        setText(`m-infocoordinates-datum-${safeCode}`, this.getDatum_(code));
        if (isGeo) {
          setText(`m-infocoordinates-latitude-${safeCode}`, values.latitude);
          setText(`m-infocoordinates-longitude-${safeCode}`, values.longitude);
        } else {
          setText(`m-infocoordinates-coordX-${safeCode}`, values.x);
          setText(`m-infocoordinates-coordY-${safeCode}`, values.y);
        }
      });
    } else {
      if (!this.isProjGeographic) {
        gmsButton.checked = false;
      }
      gmsButton.disabled = point === undefined || !this.isProjGeographic;
      element.querySelector('#m-infocoordinates-geo-coords').classList.toggle('noDisplay', !this.isProjGeographic);
      element.querySelector('#m-infocoordinates-utm-coords').classList.toggle('noDisplay', this.isProjGeographic);
      const values = this.getDisplayValues_(point, this.selectedProjection, gmsButton.checked);
      setText('m-infocoordinates-datum', this.getDatum_(this.selectedProjection));
      setText('m-infocoordinates-latitude', values.latitude);
      setText('m-infocoordinates-longitude', values.longitude);
      setText('m-infocoordinates-coordX', values.x);
      setText('m-infocoordinates-coordY', values.y);
    }
  }

  /**
   * Este método pinta la altitud del punto elegido.
   *
   * @private
   * @function
   */
  renderAltitude_() {
    const point = this.getSelectedPoint_();
    this.getElement().querySelector('#m-infocoordinates-altitude').textContent = point === undefined
      ? '--'
      : this.formatAltitude_(point.altitude);
  }

  /**
   * Este método devuelve el punto elegido.
   *
   * @private
   * @function
   * @returns {InfocoordinatesPoint|undefined} Punto elegido.
   */
  getSelectedPoint_() {
    return this.points_.find((point) => point.id === this.selectedId_);
  }

  /**
   * Este método indica si las coordenadas geográficas se muestran en sexagesimal.
   *
   * @private
   * @function
   * @returns {Boolean} Verdadero si está marcado el formato GMS.
   */
  isGMS_() {
    return this.getElement().querySelector('#m-infocoordinates-buttonConversorFormat').checked;
  }

  /**
   * Este método indica si un sistema de referencia es geográfico.
   *
   * @private
   * @function
   * @param {String} srs Código EPSG.
   * @returns {Boolean} Verdadero si sus unidades son grados.
   */
  isGeographic_(srs) {
    return ['d', 'degrees'].includes(this.getImpl().getProjectionUnits(srs));
  }

  /**
   * Este método devuelve el datum de un sistema de referencia o, si no se conoce, su
   * código.
   *
   * @private
   * @function
   * @param {String} srs Código EPSG.
   * @returns {String} Datum.
   */
  getDatum_(srs) {
    const projection = this.getImpl().getSupportedProjections()
      .find((candidate) => candidate.codes.includes(srs));
    return projection ? projection.datum : srs;
  }

  /**
   * Este método calcula las coordenadas de un punto: las geográficas en EPSG:4326 y las
   * del sistema de referencia indicado.
   *
   * @public
   * @function
   * @param {InfocoordinatesPoint} point Punto.
   * @param {String} srs Sistema de referencia de x e y.
   * @param {Boolean} gms Escribe las geográficas en grados, minutos y segundos.
   * @returns {Object} longitude, latitude, x e y con punto decimal.
   * @api
   */
  getCoordinates(point, srs, gms) {
    const impl = this.getImpl();
    const [longitude, latitude] = impl.transform(point.coordinate, point.srs, 'EPSG:4326');
    const [x, y] = impl.transform(point.coordinate, point.srs, srs);
    return {
      longitude: gms
        ? degreesToStringHDMS('EW', longitude, 2)
        : longitude.toFixed(this.decimalGEOcoord_),
      latitude: gms
        ? degreesToStringHDMS('NS', latitude, 2)
        : latitude.toFixed(this.decimalGEOcoord_),
      x: x.toFixed(this.decimalUTMcoord_),
      y: y.toFixed(this.decimalUTMcoord_),
    };
  }

  /**
   * Este método devuelve las coordenadas de un punto como se muestran en el panel: con
   * coma decimal y las proyectadas con punto de miles.
   *
   * @private
   * @function
   * @param {InfocoordinatesPoint|undefined} point Punto.
   * @param {String} srs Sistema de referencia de x e y.
   * @param {Boolean} gms Escribe las geográficas en grados, minutos y segundos.
   * @returns {Object} longitude, latitude, x e y; '--' si no hay punto.
   */
  getDisplayValues_(point, srs, gms) {
    let values = {
      longitude: '--',
      latitude: '--',
      x: '--',
      y: '--',
    };
    if (point !== undefined) {
      const coordinates = this.getCoordinates(point, srs, gms);
      values = {
        longitude: coordinates.longitude.replace('.', ','),
        latitude: coordinates.latitude.replace('.', ','),
        x: formatUTMCoordinate(coordinates.x),
        y: formatUTMCoordinate(coordinates.y),
      };
    }
    return values;
  }

  /**
   * Este método devuelve las coordenadas de un punto para copiarlas o descargarlas.
   *
   * @private
   * @function
   * @param {InfocoordinatesPoint} point Punto.
   * @param {String} srs Sistema de referencia.
   * @param {Boolean} geographic Devuelve longitud y latitud en lugar de x e y.
   * @param {Boolean} gms Escribe las geográficas en grados, minutos y segundos.
   * @returns {String} Coordenadas separadas por coma.
   */
  getExportCoordinates_(point, srs, geographic, gms) {
    const coordinates = this.getCoordinates(point, srs, gms);
    return geographic
      ? `${coordinates.longitude},${coordinates.latitude}`
      : `${coordinates.x},${coordinates.y}`;
  }

  /**
   * Este método escribe la altitud como se muestra en el panel.
   *
   * @private
   * @function
   * @param {Number|null|undefined} altitude Altitud.
   * @returns {String} Altitud con coma decimal o el estado de la consulta.
   */
  formatAltitude_(altitude) {
    let text;
    if (altitude === undefined) {
      text = getValue('readingAltitude');
    } else if (altitude === null) {
      text = getValue('noDatafromElevationProcess');
    } else {
      text = altitude.toFixed(2).replace('.', ',');
    }
    return text;
  }

  /**
   * Este método devuelve la altitud de un punto para copiarla o descargarla.
   *
   * @private
   * @function
   * @param {InfocoordinatesPoint} point Punto.
   * @returns {Number|String} Altitud con dos decimales o '-' si no se conoce.
   */
  exportAltitude_(point) {
    return typeof point.altitude === 'number' ? parseFloat(point.altitude.toFixed(2)) : '-';
  }

  /**
   * Este método copia un texto al portapapeles y avisa.
   *
   * @private
   * @function
   * @param {String} text Texto.
   */
  copyToClipboard_(text) {
    navigator.clipboard.writeText(text);
    IDEE.toast.success(getValue('clipboard'));
  }

  /**
   * Este método copia la longitud, la latitud y la altitud del punto elegido.
   *
   * @public
   * @function
   * @api
   */
  copylatlon() {
    const point = this.getSelectedPoint_();
    const proj = ['25829', '25830', '25831'].some((code) => this.selectedProjection.includes(code))
      ? 'EPSG:4258'
      : 'EPSG:4326';
    const gms = this.isGMS_();
    const coordinates = this.getExportCoordinates_(point, this.selectedProjection, true, gms);
    this.copyToClipboard_(`${coordinates},${this.exportAltitude_(point)},${proj}`);
  }

  /**
   * Este método copia la x, la y y la altitud del punto elegido.
   *
   * @public
   * @function
   * @api
   */
  copyxy() {
    const point = this.getSelectedPoint_();
    const coordinates = this.getExportCoordinates_(point, this.selectedProjection, false, false);
    this.copyToClipboard_(`${coordinates},${this.exportAltitude_(point)},${this.selectedProjection}`);
  }

  /**
   * Este método copia la longitud, la latitud y la altitud del punto elegido con
   * epsgResults.
   *
   * @public
   * @function
   * @param {String} epsgCode Código EPSG.
   * @api
   */
  copylatlonMulti(epsgCode) {
    const point = this.getSelectedPoint_();
    const coordinates = this.getExportCoordinates_(point, epsgCode, true, this.isGMS_());
    this.copyToClipboard_(`${coordinates},${this.exportAltitude_(point)},${epsgCode}`);
  }

  /**
   * Este método copia la x, la y y la altitud del punto elegido con epsgResults.
   *
   * @public
   * @function
   * @param {String} epsgCode Código EPSG.
   * @api
   */
  copyxyMulti(epsgCode) {
    const point = this.getSelectedPoint_();
    const coordinates = this.getExportCoordinates_(point, epsgCode, false, false);
    this.copyToClipboard_(`${coordinates},${this.exportAltitude_(point)},${epsgCode}`);
  }

  /**
   * Este método copia las coordenadas de todos los puntos.
   *
   * @public
   * @function
   * @api
   */
  copyAllPoints() {
    const gms = this.isGMS_();
    const pointLabel = getValue('point').replace(':', '');
    let text;
    if (this.epsgResults) {
      text = this.points_.map((point, index) => {
        const lines = this.epsgResultsTemplate.map(({ code, isGeo }) => {
          const coordinates = this.getExportCoordinates_(point, code, isGeo, gms);
          return `${code}: ${coordinates},${this.exportAltitude_(point)}`;
        });
        return `${pointLabel} ${index + 1}\n${lines.join('\n')}`;
      }).join('\n\n');
    } else {
      const header = `${pointLabel},${this.isProjGeographic ? 'Long,Lat' : 'X,Y'},Alt,EPSG\n`;
      text = header.concat(...this.points_.map((point, index) => {
        const coordinates = this.getExportCoordinates_(
          point,
          this.selectedProjection,
          this.isProjGeographic,
          gms,
        );
        return `${index + 1},${coordinates},${this.exportAltitude_(point)},${this.selectedProjection}\n`;
      }));
    }
    this.copyToClipboard_(text);
  }

  /**
   * Este método descarga las coordenadas de todos los puntos en TXT o CSV.
   *
   * @public
   * @function
   * @api
   */
  importAllPoints() {
    const gms = this.isGMS_();
    const csv = this.outputDownloadFormat === 'csv';
    const printDocument = [];

    if (this.epsgResults && csv) {
      printDocument.push(`${getValue('point').replace(':', '')},Coord1,Coord2,Alt,EPSG\n`);
      this.points_.forEach((point, index) => {
        this.epsgResultsTemplate.forEach(({ code, isGeo }) => {
          const coordinates = this.getExportCoordinates_(point, code, isGeo, gms);
          printDocument.push(`${index + 1},${coordinates},${this.exportAltitude_(point)},${code}\n`);
        });
      });
    } else if (this.epsgResults) {
      this.points_.forEach((point, index) => {
        printDocument.push(`${getValue('point').replace(':', ' ')}${index + 1}:\n`);
        this.epsgResultsTemplate.forEach(({ code, isGeo }) => {
          const coordinates = this.getExportCoordinates_(point, code, isGeo, gms);
          printDocument.push(`${code}: [${coordinates},${this.exportAltitude_(point)}]\n`);
        });
        printDocument.push('\n');
      });
    } else {
      if (csv) {
        printDocument.push(`${getValue('point').replace(':', '')},${this.isProjGeographic ? 'Long,Lat' : 'X,Y'},Alt,EPSG\n`);
      }
      this.points_.forEach((point, index) => {
        const coordinates = this.getExportCoordinates_(
          point,
          this.selectedProjection,
          this.isProjGeographic,
          gms,
        );
        const altitude = this.exportAltitude_(point);
        if (csv) {
          printDocument.push(`${index + 1},${coordinates},${altitude},${this.selectedProjection}\n`);
        } else {
          printDocument.push(`${getValue('point').replace(':', ' ')}${index + 1}: \n`);
          printDocument.push(`${this.selectedProjection}: `);
          printDocument.push(`[${coordinates},${altitude}]\n`);
        }
      });
    }

    const blob = new Blob(printDocument, { type: csv ? 'text/csv' : 'text/plain' });
    const f = new Date();
    const titulo = 'mapa_'.concat(f.getFullYear(), '-', f.getMonth() + 1, '-', f.getDate(), '_', f.getHours(), f.getMinutes(), f.getSeconds());
    this.descargarArchivo(blob, titulo.concat(`.${this.outputDownloadFormat}`));
  }

  /**
   * Este método descarga un fichero.
   *
   * @public
   * @function
   * @param {Blob} contenidoEnBlob Contenido.
   * @param {String} nombreArchivo Nombre del fichero.
   * @api
   */
  descargarArchivo(contenidoEnBlob, nombreArchivo) {
    const reader = new FileReader();
    reader.onload = (event) => {
      const save = document.createElement('a');
      save.href = event.target.result;
      save.target = '_blank';
      save.download = nombreArchivo || 'archivo.dat';
      const clicEvent = new MouseEvent('click', {
        'view': window,
        'bubbles': true,
        'cancelable': true,
      });
      save.dispatchEvent(clicEvent);
    };
    reader.readAsDataURL(contenidoEnBlob);
  }

  /**
   * This function compares controls
   *
   * @public
   * @function
   * @param {IDEE.Control} control to compare
   * @api stable
   */
  equals(control) {
    return control instanceof InfocoordinatesControl;
  }

  /**
   * Este método aplica el orden de tabulación a los elementos de la vista.
   *
   * @public
   * @function
   * @param {HTMLElement} html Vista del control.
   * @api
   */
  accessibilityTab(html) {
    html.querySelectorAll('[tabindex="0"]').forEach((el) => el.setAttribute('tabindex', this.order));
  }

  /**
   * Este método abre la ayuda.
   *
   * @public
   * @function
   * @api
   */
  showHelp() {
    window.open(this.helpUrl, '_blank');
  }

  /**
   * Este método destruye el control.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.deactivate();
    if (this.selectEditable_ !== null) {
      this.selectEditable_.destroy();
      this.selectEditable_ = null;
    }
    this.points_ = [];
    this.getImpl().destroy();
  }
}
